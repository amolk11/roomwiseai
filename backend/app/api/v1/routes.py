from __future__ import annotations

from fastapi import APIRouter, Depends, Request

from app.agents.offline_demo import run_offline_demo_turn
from app.agents.orchestrator import BoundedAgentOrchestrator
from app.core.config import Settings
from app.core.exceptions import AssistantServiceError
from app.providers.base import LLMProvider
from app.providers.openrouter import OpenRouterProvider
from app.schemas.assistant import (
    ASSISTANT_CONTRACT_VERSION,
    AssistantRequest,
    AssistantResponse,
    BackendHealthResponse,
)

router = APIRouter(prefix="/api/v1", tags=["assistant"])


def get_app_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_provider(request: Request, settings: Settings = Depends(get_app_settings)) -> LLMProvider:
    override = getattr(request.app.state, "provider_override", None)
    if override is not None:
        return override
    http_client = request.app.state.http_client
    return OpenRouterProvider(settings=settings, http_client=http_client)


@router.get("/health", response_model=BackendHealthResponse)
async def health(settings: Settings = Depends(get_app_settings)) -> BackendHealthResponse:
    return BackendHealthResponse(
        status="ok",
        providerConfigured=settings.provider_configured,
        model=settings.openrouter_model,
        offlineDemoAvailable=True,
        contractVersion=ASSISTANT_CONTRACT_VERSION,
    )


@router.post("/assistant/offline-demo", response_model=AssistantResponse)
async def assistant_offline_demo(payload: AssistantRequest) -> AssistantResponse:
    return run_offline_demo_turn(payload)


@router.post("/assistant/chat", response_model=AssistantResponse)
async def assistant_chat(
    payload: AssistantRequest,
    request: Request,
    settings: Settings = Depends(get_app_settings),
    provider: LLMProvider = Depends(get_provider),
) -> AssistantResponse:
    body_bytes = len(payload.model_dump_json().encode("utf-8"))
    if body_bytes > settings.assistant_max_context_bytes:
        raise AssistantServiceError(
            status_code=413,
            code="CONTEXT_TOO_LARGE",
            message="Assistant request context exceeds maximum allowed size.",
            retryable=False,
            suggest_offline_demo=True,
        )

    client_host = request.client.host if request.client and request.client.host else "local"
    await request.app.state.rate_limiter.check_and_record(client_host)

    if payload.mode == "offline-demo":
        return run_offline_demo_turn(payload)

    await request.app.state.concurrency_limiter.acquire_or_reject()
    try:
        orchestrator = BoundedAgentOrchestrator(provider=provider, settings=settings)
        return await orchestrator.run_turn(payload)
    finally:
        request.app.state.concurrency_limiter.release()
