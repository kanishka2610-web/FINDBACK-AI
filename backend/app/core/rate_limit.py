"""Sliding-window API rate limiter for sensitive FastAPI endpoints."""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from typing import Callable

from fastapi import HTTPException, Request, status


class SlidingWindowRateLimiter:
    """Thread-safe per-key sliding-window rate limiter with stale bucket eviction."""

    def __init__(self, max_keys: int = 10_000) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()
        self._max_keys = max_keys

    def _evict_stale_locked(self, now: float, max_window: int) -> None:
        cutoff = now - max_window
        stale_keys = [
            k
            for k, dq in self._hits.items()
            if not dq or dq[-1] < cutoff
        ]
        for k in stale_keys:
            self._hits.pop(k, None)
        while len(self._hits) >= self._max_keys:
            oldest_key = next(iter(self._hits))
            self._hits.pop(oldest_key, None)

    def check(self, key: str, max_requests: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            if len(self._hits) >= self._max_keys and key not in self._hits:
                self._evict_stale_locked(now, window_seconds)
            dq = self._hits[key]
            while dq and dq[0] < cutoff:
                dq.popleft()
            if len(dq) >= max_requests:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail={
                        "code": "RATE_LIMITED",
                        "message": f"Rate limit exceeded ({max_requests} requests per {window_seconds}s).",
                    },
                )
            dq.append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


_global_limiter = SlidingWindowRateLimiter()


def get_rate_limiter() -> SlidingWindowRateLimiter:
    return _global_limiter


def rate_limit_dependency(
    scope: str,
    *,
    max_requests: int = 30,
    window_seconds: int = 60,
) -> Callable[[Request], None]:
    """Return a FastAPI dependency enforcing per-client-IP sliding window limits."""

    def _enforce(request: Request) -> None:
        forwarded_for = request.headers.get("x-forwarded-for", "")
        forwarded_ip = forwarded_for.split(",")[0].strip() if forwarded_for else ""
        client_host = forwarded_ip or (request.client.host if request.client else "unknown")
        key = f"{scope}:{client_host}"
        _global_limiter.check(key, max_requests=max_requests, window_seconds=window_seconds)

    return _enforce
