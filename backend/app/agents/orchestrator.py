from __future__ import annotations

import asyncio
import json
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.core.config import Settings
from app.core.exceptions import AssistantServiceError
from app.prompts.system_prompt import SYSTEM_PROMPT, build_context_user_block
from app.providers.base import LLMProvider, ProviderUsageData
from app.schemas.assistant import (
    ASSISTANT_CONTRACT_VERSION,
    AssistantProposal,
    AssistantRequest,
    AssistantResponse,
    AssistantUsage,
    AssistantWarning,
    ProposedAction,
)
from app.tools.registry import (
    build_proposal_from_actions,
    build_verified_metric_references,
    execute_allowlisted_tool,
    get_openai_tools,
)


class _StructuredFinalPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    assistantMessage: str = Field(min_length=1, max_length=4000)


_FINAL_RESPONSE_FORMAT: dict[str, Any] = {
    "type": "json_schema",
    "json_schema": {
        "name": "roomwise_assistant_reply",
        "strict": True,
        "schema": {
            "type": "object",
            "properties": {
                "assistantMessage": {"type": "string"},
            },
            "required": ["assistantMessage"],
            "additionalProperties": False,
        },
    },
}


class BoundedAgentOrchestrator:
    """Deterministic bounded tool-calling state machine for RoomWise AI."""

    def __init__(self, provider: LLMProvider, settings: Settings) -> None:
        self._provider = provider
        self._settings = settings

    async def run_turn(self, request: AssistantRequest) -> AssistantResponse:
        loop = asyncio.get_running_loop()
        deadline = loop.time() + self._settings.assistant_turn_timeout_seconds

        messages: list[dict[str, Any]] = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": build_context_user_block(request.roomContext)},
        ]
        for entry in request.history[-8:]:
            rev_note = (
                f" [historical revision: {entry.baseRevisionKey}]"
                if entry.baseRevisionKey
                and entry.baseRevisionKey != request.roomContext.baseRevisionKey
                else ""
            )
            messages.append({"role": entry.role, "content": f"{entry.content}{rev_note}"})
        messages.append({"role": "user", "content": request.message})

        tools = get_openai_tools()
        accumulated_actions: list[ProposedAction] = []
        accumulated_reasons: list[str] = []
        warnings: list[AssistantWarning] = []

        invocations = 0
        tool_calls_used = 0
        repair_retries = 0
        tool_result_bytes = 0
        cumulative_usage = ProviderUsageData()

        while invocations < self._settings.assistant_max_model_invocations:
            remaining = deadline - loop.time()
            if remaining <= 0.3:
                raise AssistantServiceError(
                    status_code=504,
                    code="ASSISTANT_TURN_TIMEOUT",
                    message="Assistant turn exceeded the overall 30-second budget.",
                    retryable=True,
                    suggest_offline_demo=True,
                )

            if (
                cumulative_usage.total_tokens is not None
                and cumulative_usage.total_tokens >= self._settings.assistant_max_cumulative_tokens
            ):
                warnings.append(
                    AssistantWarning(
                        code="TOKEN_BUDGET_REACHED",
                        message="Cumulative per-turn token budget reached; returning grounded summary.",
                        severity="warning",
                    )
                )
                break

            invocations += 1
            # Offer structured output when no further tools are forced
            result = await self._provider.complete(
                messages=messages,
                tools=tools if tool_calls_used < self._settings.assistant_max_tool_calls else None,
                response_format=_FINAL_RESPONSE_FORMAT
                if tool_calls_used >= self._settings.assistant_max_tool_calls
                else None,
                max_tokens=self._settings.openrouter_max_tokens,
                timeout_seconds=remaining,
            )
            _accumulate_usage(cumulative_usage, result.usage)

            if result.tool_calls:
                messages.append(
                    {
                        "role": "assistant",
                        "content": result.content or "",
                        "tool_calls": [
                            {
                                "id": tc.id,
                                "type": "function",
                                "function": {"name": tc.name, "arguments": tc.arguments_json},
                            }
                            for tc in result.tool_calls
                        ],
                    }
                )
                had_invalid_tool = False
                for tc in result.tool_calls:
                    if tool_calls_used >= self._settings.assistant_max_tool_calls:
                        warnings.append(
                            AssistantWarning(
                                code="TOOL_CALL_BUDGET_REACHED",
                                message="Maximum tool calls per turn reached.",
                                severity="warning",
                            )
                        )
                        messages.append(
                            {
                                "role": "tool",
                                "tool_call_id": tc.id,
                                "content": json.dumps(
                                    {"ok": False, "error": "Per-turn tool call budget reached."}
                                ),
                            }
                        )
                        continue

                    tool_calls_used += 1
                    tool_payload, action, reason = execute_allowlisted_tool(
                        tool_name=tc.name,
                        arguments_json=tc.arguments_json,
                        ctx=request.roomContext,
                    )
                    if not tool_payload.get("ok"):
                        had_invalid_tool = True
                    if action is not None and len(accumulated_actions) < 12:
                        accumulated_actions.append(action)
                        if reason:
                            accumulated_reasons.append(reason)

                    serialized = json.dumps(tool_payload, ensure_ascii=True)
                    tool_result_bytes += len(serialized.encode("utf-8"))
                    if tool_result_bytes > self._settings.assistant_max_tool_result_bytes:
                        warnings.append(
                            AssistantWarning(
                                code="TOOL_RESULT_BUDGET_REACHED",
                                message="Accumulated tool result size limit reached.",
                                severity="warning",
                            )
                        )
                        break

                    messages.append({"role": "tool", "tool_call_id": tc.id, "content": serialized})

                if (
                    had_invalid_tool
                    and repair_retries < self._settings.assistant_max_repair_retries
                ):
                    repair_retries += 1
                continue

            assistant_text = _extract_assistant_text(result.content)
            if assistant_text is not None:
                return _build_response(
                    request=request,
                    assistant_message=assistant_text,
                    actions=accumulated_actions,
                    reasons=accumulated_reasons,
                    warnings=warnings,
                    usage=cumulative_usage,
                )

            if repair_retries < self._settings.assistant_max_repair_retries:
                repair_retries += 1
                messages.append(
                    {
                        "role": "user",
                        "content": (
                            "Your previous output was empty or invalid. "
                            "Respond with a concise grounded explanation."
                        ),
                    }
                )
                continue
            break

        fallback_message = (
            "Prepared grounded room proposals for your review."
            if accumulated_actions
            else (
                f"Room score is {request.roomContext.spatialReportSummary.overallScore}/100 "
                f"with {request.roomContext.spatialReportSummary.blockingCollisionCount} blocking collision(s)."
            )
        )
        return _build_response(
            request=request,
            assistant_message=fallback_message,
            actions=accumulated_actions,
            reasons=accumulated_reasons,
            warnings=warnings,
            usage=cumulative_usage,
        )


def _extract_assistant_text(raw_content: str | None) -> str | None:
    if not raw_content or not raw_content.strip():
        return None
    stripped = raw_content.strip()
    if stripped.startswith("{"):
        try:
            parsed = _StructuredFinalPayload.model_validate_json(stripped)
            return parsed.assistantMessage.strip()
        except ValidationError:
            pass
    return stripped[:4000]


def _accumulate_usage(target: ProviderUsageData, delta: ProviderUsageData | None) -> None:
    if delta is None:
        return
    if delta.prompt_tokens is not None:
        target.prompt_tokens = (target.prompt_tokens or 0) + delta.prompt_tokens
    if delta.completion_tokens is not None:
        target.completion_tokens = (target.completion_tokens or 0) + delta.completion_tokens
    if delta.total_tokens is not None:
        target.total_tokens = (target.total_tokens or 0) + delta.total_tokens
    if delta.cost is not None:
        target.cost = (target.cost or 0.0) + delta.cost
        target.cost_currency = delta.cost_currency or "USD"
    if delta.model:
        target.model = delta.model


def _build_response(
    *,
    request: AssistantRequest,
    assistant_message: str,
    actions: list[ProposedAction],
    reasons: list[str],
    warnings: list[AssistantWarning],
    usage: ProviderUsageData,
) -> AssistantResponse:
    proposals: list[AssistantProposal] = []
    if actions:
        proposals.append(
            build_proposal_from_actions(
                request_id=request.requestId,
                ctx=request.roomContext,
                actions=actions,
                reasons=reasons,
            )
        )

    usage_model = (
        AssistantUsage(
            promptTokens=usage.prompt_tokens,
            completionTokens=usage.completion_tokens,
            totalTokens=usage.total_tokens,
            cost=round(usage.cost, 6) if usage.cost is not None else None,
            costCurrency=usage.cost_currency,
            costSource="provider_reported" if usage.cost is not None else "unavailable",
            model=usage.model,
        )
        if any(
            v is not None
            for v in (usage.prompt_tokens, usage.completion_tokens, usage.total_tokens, usage.cost)
        )
        else None
    )

    return AssistantResponse(
        requestId=request.requestId,
        contractVersion=ASSISTANT_CONTRACT_VERSION,
        baseRevisionKey=request.roomContext.baseRevisionKey,
        modeUsed=request.mode,
        assistantMessage=assistant_message,
        citedMetrics=build_verified_metric_references(request.roomContext),
        proposals=proposals,
        warnings=warnings,
        usage=usage_model,
    )
