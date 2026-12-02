from __future__ import annotations

import asyncio
import time
from collections import defaultdict, deque

from app.core.exceptions import AssistantServiceError


class SlidingWindowRateLimiter:
    """Bounded in-memory per-client-IP sliding-window rate limiter."""

    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = asyncio.Lock()

    async def check_and_record(self, client_key: str) -> None:
        now = time.monotonic()
        cutoff = now - self._window_seconds
        async with self._lock:
            bucket = self._buckets[client_key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= self._max_requests:
                raise AssistantServiceError(
                    status_code=429,
                    code="RATE_LIMIT_EXCEEDED",
                    message="Too many assistant requests. Please wait a moment before retrying.",
                    retryable=True,
                    suggest_offline_demo=True,
                )
            bucket.append(now)


class ConcurrencyLimiter:
    """Bounded concurrent request semaphore that fails fast when saturated."""

    def __init__(self, max_concurrent: int) -> None:
        self._semaphore = asyncio.Semaphore(max_concurrent)

    async def acquire_or_reject(self) -> None:
        try:
            await asyncio.wait_for(self._semaphore.acquire(), timeout=0.05)
        except TimeoutError as exc:
            raise AssistantServiceError(
                status_code=503,
                code="CONCURRENCY_LIMIT_REACHED",
                message="Assistant backend is busy handling concurrent requests.",
                retryable=True,
                suggest_offline_demo=True,
            ) from exc

    def release(self) -> None:
        self._semaphore.release()
