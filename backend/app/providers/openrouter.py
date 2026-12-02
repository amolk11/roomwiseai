from __future__ import annotations

import asyncio
import json
from typing import Any

import httpx

from app.core.config import Settings
from app.core.exceptions import AssistantServiceError
from app.core.logging import redact_secrets
from app.providers.base import ProviderCompletionResult, ProviderToolCall, ProviderUsageData

_TRANSIENT_STATUS_CODES = {429, 502, 503, 504}


class OpenRouterProvider:
    """Isolated OpenRouter Chat Completions adapter over reusable httpx.AsyncClient."""

    def __init__(self, settings: Settings, http_client: httpx.AsyncClient) -> None:
        self._settings = settings
        self._client = http_client

    async def complete(
        self,
        *,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None,
        response_format: dict[str, Any] | None,
        max_tokens: int,
        timeout_seconds: float,
    ) -> ProviderCompletionResult:
        api_key = self._settings.get_openrouter_api_key()
        if not api_key:
            raise AssistantServiceError(
                status_code=503,
                code="PROVIDER_NOT_CONFIGURED",
                message="OpenRouter API key is not configured on the backend.",
                retryable=False,
                suggest_offline_demo=True,
            )

        endpoint = f"{self._settings.openrouter_base_url.rstrip('/')}/chat/completions"
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": self._settings.openrouter_app_url,
            "X-Title": self._settings.openrouter_app_title,
        }

        payload: dict[str, Any] = {
            "model": self._settings.openrouter_model,
            "messages": messages,
            "max_tokens": max_tokens,
            "temperature": 0.1,
        }
        if tools:
            payload["tools"] = tools
            payload["tool_choice"] = "auto"
        if response_format is not None:
            payload["response_format"] = response_format
        if self._settings.openrouter_require_parameters and (tools or response_format):
            payload["provider"] = {"require_parameters": True}

        effective_timeout = min(self._settings.openrouter_timeout_seconds, timeout_seconds)
        loop = asyncio.get_running_loop()
        deadline = loop.time() + max(0.5, effective_timeout)
        attempts = 1 + self._settings.openrouter_max_retries
        last_error: AssistantServiceError | None = None

        for attempt in range(attempts):
            remaining = deadline - loop.time()
            if remaining <= 0.2:
                raise AssistantServiceError(
                    status_code=504,
                    code="OPENROUTER_TIMEOUT",
                    message="OpenRouter request exceeded remaining turn deadline.",
                    retryable=True,
                    suggest_offline_demo=True,
                )

            try:
                response = await self._client.post(
                    endpoint,
                    headers=headers,
                    json=payload,
                    timeout=remaining,
                )
            except httpx.TimeoutException as exc:
                last_error = AssistantServiceError(
                    status_code=504,
                    code="OPENROUTER_TIMEOUT",
                    message="OpenRouter request timed out.",
                    retryable=True,
                    suggest_offline_demo=True,
                )
                if attempt + 1 < attempts:
                    await asyncio.sleep(
                        min(0.5 * (2**attempt), max(0.0, deadline - loop.time() - 0.2))
                    )
                    continue
                raise last_error from exc
            except httpx.HTTPError as exc:
                last_error = AssistantServiceError(
                    status_code=503,
                    code="OPENROUTER_UNREACHABLE",
                    message="Unable to reach OpenRouter service.",
                    retryable=True,
                    suggest_offline_demo=True,
                )
                if attempt + 1 < attempts:
                    await asyncio.sleep(
                        min(0.5 * (2**attempt), max(0.0, deadline - loop.time() - 0.2))
                    )
                    continue
                raise last_error from exc

            if response.status_code in (401, 403):
                raise AssistantServiceError(
                    status_code=response.status_code,
                    code="OPENROUTER_AUTH_FAILED",
                    message="OpenRouter authentication failed. Verify OPENROUTER_API_KEY in backend/.env.",
                    retryable=False,
                    suggest_offline_demo=True,
                )

            if response.status_code in _TRANSIENT_STATUS_CODES:
                retry_after = _parse_retry_after(response.headers.get("retry-after"))
                code = (
                    "OPENROUTER_RATE_LIMITED"
                    if response.status_code == 429
                    else "OPENROUTER_UNAVAILABLE"
                )
                msg = (
                    "OpenRouter rate limit reached. Retry shortly or switch to Offline Demo Mode."
                    if response.status_code == 429
                    else f"OpenRouter temporary upstream error ({response.status_code})."
                )
                last_error = AssistantServiceError(
                    status_code=response.status_code,
                    code=code,
                    message=msg,
                    retryable=True,
                    suggest_offline_demo=True,
                )
                if attempt + 1 < attempts:
                    backoff = retry_after if retry_after is not None else 0.5 * (2**attempt)
                    sleep_for = min(backoff, max(0.0, deadline - loop.time() - 0.2))
                    if sleep_for > 0:
                        await asyncio.sleep(sleep_for)
                    continue
                raise last_error

            if response.status_code in (400, 404, 422):
                err_msg = _extract_safe_error_message(response, api_key)
                # Structured-output fallback: if model/provider rejects response_format, retry once without it
                if response_format is not None and (
                    "response_format" in err_msg.lower()
                    or "json_schema" in err_msg.lower()
                    or "require_parameters" in err_msg.lower()
                    or "no endpoints found" in err_msg.lower()
                ):
                    payload.pop("response_format", None)
                    response_format = None
                    if not tools:
                        payload.pop("provider", None)
                    continue

                raise AssistantServiceError(
                    status_code=502,
                    code="PROVIDER_CAPABILITY_ERROR",
                    message=f"OpenRouter rejected request parameters: {err_msg}",
                    retryable=False,
                    suggest_offline_demo=True,
                )

            if response.status_code >= 400:
                err_msg = _extract_safe_error_message(response, api_key)
                raise AssistantServiceError(
                    status_code=502,
                    code="OPENROUTER_ERROR",
                    message=f"OpenRouter returned status {response.status_code}: {err_msg}",
                    retryable=False,
                    suggest_offline_demo=True,
                )

            return _parse_openrouter_response(response.json())

        assert last_error is not None
        raise last_error


def _parse_retry_after(header_value: str | None) -> float | None:
    if not header_value:
        return None
    try:
        parsed = float(header_value.strip())
        return max(0.0, min(parsed, 10.0))
    except ValueError:
        return None


def _extract_safe_error_message(response: httpx.Response, api_key: str) -> str:
    try:
        data = response.json()
        if isinstance(data, dict):
            err = data.get("error")
            if isinstance(err, dict) and isinstance(err.get("message"), str):
                return redact_secrets(err["message"], [api_key])[:240]
            if isinstance(data.get("detail"), str):
                return redact_secrets(data["detail"], [api_key])[:240]
    except Exception:
        pass
    return redact_secrets(response.text, [api_key])[:240] or "Unknown provider error"


def _parse_openrouter_response(data: Any) -> ProviderCompletionResult:
    if not isinstance(data, dict):
        raise AssistantServiceError(
            status_code=502,
            code="INVALID_PROVIDER_RESPONSE",
            message="OpenRouter returned non-object JSON.",
            retryable=True,
            suggest_offline_demo=True,
        )

    choices = data.get("choices")
    if not isinstance(choices, list) or not choices:
        raise AssistantServiceError(
            status_code=502,
            code="INVALID_PROVIDER_RESPONSE",
            message="OpenRouter response contained no choices.",
            retryable=True,
            suggest_offline_demo=True,
        )

    choice = choices[0]
    message = choice.get("message") if isinstance(choice, dict) else None
    if not isinstance(message, dict):
        raise AssistantServiceError(
            status_code=502,
            code="INVALID_PROVIDER_RESPONSE",
            message="OpenRouter choice missing message object.",
            retryable=True,
            suggest_offline_demo=True,
        )

    tool_calls: list[ProviderToolCall] = []
    raw_tool_calls = message.get("tool_calls") or []
    if isinstance(raw_tool_calls, list):
        for idx, tc in enumerate(raw_tool_calls):
            if not isinstance(tc, dict):
                continue
            fn = tc.get("function")
            if not isinstance(fn, dict) or not isinstance(fn.get("name"), str):
                continue
            args = fn.get("arguments")
            args_str = args if isinstance(args, str) else json.dumps(args or {})
            tool_calls.append(
                ProviderToolCall(
                    id=str(tc.get("id") or f"call_{idx}"),
                    name=fn["name"],
                    arguments_json=args_str,
                )
            )

    usage_raw = data.get("usage")
    usage: ProviderUsageData | None = None
    if isinstance(usage_raw, dict):
        cost_val = usage_raw.get("cost")
        usage = ProviderUsageData(
            prompt_tokens=_safe_int(usage_raw.get("prompt_tokens")),
            completion_tokens=_safe_int(usage_raw.get("completion_tokens")),
            total_tokens=_safe_int(usage_raw.get("total_tokens")),
            cost=float(cost_val) if isinstance(cost_val, int | float) else None,
            cost_currency="USD" if isinstance(cost_val, int | float) else None,
            model=str(data.get("model")) if data.get("model") else None,
        )

    content = message.get("content")
    return ProviderCompletionResult(
        content=content if isinstance(content, str) else None,
        tool_calls=tool_calls,
        usage=usage,
        finish_reason=str(choice.get("finish_reason")) if choice.get("finish_reason") else None,
    )


def _safe_int(value: Any) -> int | None:
    return int(value) if isinstance(value, int) and not isinstance(value, bool) else None
