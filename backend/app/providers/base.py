from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol


@dataclass(slots=True)
class ProviderToolCall:
    id: str
    name: str
    arguments_json: str


@dataclass(slots=True)
class ProviderUsageData:
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None
    cost: float | None = None
    cost_currency: str | None = None
    model: str | None = None


@dataclass(slots=True)
class ProviderCompletionResult:
    content: str | None = None
    tool_calls: list[ProviderToolCall] = field(default_factory=list)
    usage: ProviderUsageData | None = None
    finish_reason: str | None = None


class LLMProvider(Protocol):
    """Typed async interface isolating OpenRouter from mock/test providers."""

    async def complete(
        self,
        *,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None,
        response_format: dict[str, Any] | None,
        max_tokens: int,
        timeout_seconds: float,
    ) -> ProviderCompletionResult: ...


class MockLLMProvider:
    """Deterministic scripted provider for automated unit & contract tests."""

    def __init__(self, responses: list[ProviderCompletionResult | Exception]) -> None:
        self._responses = list(responses)
        self.calls: list[dict[str, Any]] = []

    async def complete(
        self,
        *,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None,
        response_format: dict[str, Any] | None,
        max_tokens: int,
        timeout_seconds: float,
    ) -> ProviderCompletionResult:
        self.calls.append(
            {
                "messages": messages,
                "tools": tools,
                "response_format": response_format,
                "max_tokens": max_tokens,
                "timeout_seconds": timeout_seconds,
            }
        )
        if not self._responses:
            raise RuntimeError("MockLLMProvider exhausted scripted responses")
        item = self._responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return item
