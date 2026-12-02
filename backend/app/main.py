from __future__ import annotations

import uuid
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.routes import router as v1_router
from app.core.config import Settings, get_settings
from app.core.exceptions import AssistantServiceError
from app.core.logging import configure_logging, redact_secrets, request_id_ctx
from app.services.security import ConcurrencyLimiter, SlidingWindowRateLimiter


def create_app(settings_override: Settings | None = None) -> FastAPI:
    settings = settings_override or get_settings()
    logger = configure_logging()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.settings = settings
        app.state.rate_limiter = SlidingWindowRateLimiter(
            max_requests=settings.assistant_rate_limit_requests,
            window_seconds=settings.assistant_rate_limit_window_seconds,
        )
        app.state.concurrency_limiter = ConcurrencyLimiter(
            max_concurrent=settings.assistant_max_concurrent_requests
        )
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(settings.openrouter_timeout_seconds)
        ) as client:
            app.state.http_client = client
            logger.info(
                "RoomWise AI backend started",
                extra={"extra_fields": {"providerConfigured": settings.provider_configured}},
            )
            yield
            logger.info("RoomWise AI backend shutting down")

    app = FastAPI(
        title="RoomWise AI Assistant Backend",
        version="0.6.0",
        description=(
            "Stateless local FastAPI orchestrator for RoomWise AI conversational design. "
            "Not intended for unauthenticated public internet exposure."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.backend_cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "X-Request-ID"],
    )

    @app.middleware("http")
    async def request_id_middleware(request: Request, call_next):
        req_id = request.headers.get("X-Request-ID") or f"srv-{uuid.uuid4().hex[:12]}"
        token = request_id_ctx.set(req_id)
        try:
            response = await call_next(request)
            response.headers["X-Request-ID"] = req_id
            return response
        finally:
            request_id_ctx.reset(token)

    @app.exception_handler(AssistantServiceError)
    async def handle_assistant_error(_request: Request, exc: AssistantServiceError):
        secret = settings.get_openrouter_api_key()
        safe_msg = redact_secrets(exc.message, [secret] if secret else None)
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "detail": {
                    "code": exc.code,
                    "message": safe_msg,
                    "retryable": exc.retryable,
                    "suggestOfflineDemo": exc.suggest_offline_demo,
                    "details": exc.details,
                }
            },
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_request: Request, exc: RequestValidationError):
        first_err = exc.errors()[0] if exc.errors() else {"msg": "Invalid request payload"}
        loc = first_err.get("loc") or []
        field_path = ".".join(str(part) for part in loc) if loc else "request"
        msg = str(first_err.get("msg", "Invalid request schema"))
        return JSONResponse(
            status_code=422,
            content={
                "detail": {
                    "code": "INVALID_REQUEST_SCHEMA",
                    "message": f"{field_path}: {msg}",
                    "retryable": False,
                    "suggestOfflineDemo": False,
                    "details": {"errorCount": len(exc.errors()), "field": field_path},
                }
            },
        )

    app.include_router(v1_router)
    return app


app = create_app()
