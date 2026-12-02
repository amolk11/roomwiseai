from __future__ import annotations

import json
import os

import httpx
import pytest

from app.core.config import Settings
from app.core.exceptions import AssistantServiceError
from app.providers.openrouter import OpenRouterProvider


@pytest.mark.asyncio
async def test_openrouter_success_with_require_parameters_and_usage() -> None:
    captured_payload: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal captured_payload
        captured_payload = json.loads(request.content.decode("utf-8"))
        assert request.headers["Authorization"] == "Bearer sk-or-v1-testsecret123"
        return httpx.Response(
            200,
            json={
                "model": "openai/gpt-4o-mini",
                "choices": [
                    {
                        "message": {"role": "assistant", "content": "Spatial score is 52/100."},
                        "finish_reason": "stop",
                    }
                ],
                "usage": {
                    "prompt_tokens": 120,
                    "completion_tokens": 24,
                    "total_tokens": 144,
                    "cost": 0.00018,
                },
            },
        )

    settings = Settings(openrouter_api_key="sk-or-v1-testsecret123", openrouter_max_retries=1)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenRouterProvider(settings=settings, http_client=client)
        result = await provider.complete(
            messages=[{"role": "user", "content": "Explain room"}],
            tools=[
                {"type": "function", "function": {"name": "get_room_summary", "parameters": {}}}
            ],
            response_format={
                "type": "json_schema",
                "json_schema": {"name": "x", "strict": True, "schema": {}},
            },
            max_tokens=400,
            timeout_seconds=10.0,
        )

    assert captured_payload["provider"]["require_parameters"] is True
    assert result.content == "Spatial score is 52/100."
    assert result.usage is not None
    assert result.usage.total_tokens == 144
    assert result.usage.cost == pytest.approx(0.00018)


@pytest.mark.asyncio
async def test_openrouter_auth_error_redacts_api_key() -> None:
    secret = "sk-or-v1-supersecret999999"

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            401,
            json={"error": {"message": f"Invalid key {secret}"}},
        )

    settings = Settings(openrouter_api_key=secret, openrouter_max_retries=0)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenRouterProvider(settings=settings, http_client=client)
        with pytest.raises(AssistantServiceError) as exc_info:
            await provider.complete(
                messages=[{"role": "user", "content": "Hi"}],
                tools=None,
                response_format=None,
                max_tokens=200,
                timeout_seconds=5.0,
            )

    assert exc_info.value.code == "OPENROUTER_AUTH_FAILED"
    assert secret not in exc_info.value.message


@pytest.mark.asyncio
async def test_openrouter_429_retries_bounded_then_succeeds() -> None:
    calls = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            return httpx.Response(
                429, headers={"retry-after": "0.01"}, json={"error": {"message": "Rate limit"}}
            )
        return httpx.Response(
            200,
            json={"choices": [{"message": {"role": "assistant", "content": "Recovered"}}]},
        )

    settings = Settings(openrouter_api_key="sk-or-v1-testkey1234", openrouter_max_retries=1)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenRouterProvider(settings=settings, http_client=client)
        result = await provider.complete(
            messages=[{"role": "user", "content": "Hi"}],
            tools=None,
            response_format=None,
            max_tokens=200,
            timeout_seconds=5.0,
        )

    assert calls == 2
    assert result.content == "Recovered"


@pytest.mark.asyncio
async def test_openrouter_response_format_capability_fallback() -> None:
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        body = json.loads(request.content.decode("utf-8"))
        if calls == 1:
            assert "response_format" in body
            return httpx.Response(
                400, json={"error": {"message": "response_format json_schema unsupported"}}
            )
        assert "response_format" not in body
        return httpx.Response(
            200,
            json={"choices": [{"message": {"role": "assistant", "content": "Fallback ok"}}]},
        )

    settings = Settings(openrouter_api_key="sk-or-v1-testkey1234", openrouter_max_retries=1)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenRouterProvider(settings=settings, http_client=client)
        result = await provider.complete(
            messages=[{"role": "user", "content": "Hi"}],
            tools=None,
            response_format={
                "type": "json_schema",
                "json_schema": {"name": "x", "strict": True, "schema": {}},
            },
            max_tokens=200,
            timeout_seconds=5.0,
        )

    assert calls == 2
    assert result.content == "Fallback ok"


@pytest.mark.asyncio
async def test_openrouter_timeout_mapped_to_504() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("Timed out")

    settings = Settings(openrouter_api_key="sk-or-v1-testkey1234", openrouter_max_retries=0)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenRouterProvider(settings=settings, http_client=client)
        with pytest.raises(AssistantServiceError) as exc_info:
            await provider.complete(
                messages=[{"role": "user", "content": "Hi"}],
                tools=None,
                response_format=None,
                max_tokens=200,
                timeout_seconds=1.0,
            )

    assert exc_info.value.status_code == 504
    assert exc_info.value.code == "OPENROUTER_TIMEOUT"


@pytest.mark.live_openrouter
@pytest.mark.asyncio
async def test_live_openrouter_smoke() -> None:
    if os.getenv("RUN_LIVE_OPENROUTER_TESTS") != "1" or not os.getenv("OPENROUTER_API_KEY"):
        pytest.skip(
            "Opt-in live OpenRouter smoke test skipped without RUN_LIVE_OPENROUTER_TESTS=1 and OPENROUTER_API_KEY"
        )

    settings = Settings()
    async with httpx.AsyncClient() as client:
        provider = OpenRouterProvider(settings=settings, http_client=client)
        result = await provider.complete(
            messages=[{"role": "user", "content": "Reply with exactly OK."}],
            tools=None,
            response_format=None,
            max_tokens=16,
            timeout_seconds=15.0,
        )
    assert result.content is not None
