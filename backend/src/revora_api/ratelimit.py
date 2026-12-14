"""Token-bucket rate limiting and in-memory request metrics (M11, finding F-05).

Both live in process memory. With several workers or instances, each keeps its own buckets and
counters, so the effective limit is multiplied by the number of processes. A shared store
(e.g. Redis) is needed before relying on these numbers in a scaled deployment
(docs/OBSERVABILITY.md).
"""

from __future__ import annotations

import math
import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass, field

from fastapi import Depends, Request

from .auth.model import Principal
from .auth.policy import current_principal
from .errors import ApiError


class RateLimited(ApiError):
    status_code = 429
    code = "RATE_LIMITED"


class Limiter:
    """`rate_per_minute` tokens refill continuously up to `burst`. At most `max_keys` buckets are
    kept (least recently used evicted), so a flood of distinct keys cannot exhaust memory."""

    def __init__(
        self,
        rate_per_minute: float,
        burst: int,
        *,
        max_keys: int = 10_000,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.rate = rate_per_minute / 60.0
        self.burst = float(burst)
        self.max_keys = max_keys
        self.clock = clock
        self._buckets: OrderedDict[str, tuple[float, float]] = OrderedDict()
        self._lock = threading.Lock()

    def take(self, key: str) -> float:
        """Spend one token. Returns 0 when allowed, otherwise the seconds until one is available."""
        now = self.clock()
        with self._lock:
            tokens, last = self._buckets.pop(key, (self.burst, now))
            tokens = min(self.burst, tokens + (now - last) * self.rate)
            if tokens >= 1:
                self._buckets[key] = (tokens - 1, now)
                wait = 0.0
            else:
                self._buckets[key] = (tokens, now)
                wait = (1 - tokens) / self.rate if self.rate > 0 else math.inf
            while len(self._buckets) > self.max_keys:
                self._buckets.popitem(last=False)
        return wait


def retry_after(wait: float) -> int:
    return max(1, math.ceil(wait)) if math.isfinite(wait) else 3600


def expensive(request: Request, principal: Principal = Depends(current_principal)) -> None:
    """Per-subject limit for routes that parse documents, validate graphs or run tools."""
    limiter: Limiter | None = request.app.state.expensive_limiter
    if limiter is None:
        return
    wait = limiter.take(f"{principal.method}:{principal.subject}")
    if wait > 0:
        raise RateLimited(
            "Too many expensive requests. Slow down and retry later.",
            details={"retry_after_seconds": retry_after(wait), "scope": "subject"},
        )


BUCKETS_MS = (5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000)


@dataclass
class RouteStats:
    count: int = 0
    statuses: dict[str, int] = field(default_factory=dict)
    latency_buckets: list[int] = field(default_factory=lambda: [0] * (len(BUCKETS_MS) + 1))
    total_ms: float = 0.0


# HTTP method names are arbitrary tokens chosen by the client. Anything outside this set is
# counted as OTHER, so invented methods can't grow the label set (finding M7-010).
KNOWN_METHODS = frozenset({"GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"})


class Metrics:
    """Counts per (method, route template). Templates, not raw paths, so entity ids never become
    metric labels and the label set stays bounded."""

    def __init__(self) -> None:
        self._routes: dict[str, RouteStats] = {}
        self._lock = threading.Lock()
        self.started = time.time()

    def record(self, method: str, route: str, status: int, ms: float) -> None:
        key = f"{method if method in KNOWN_METHODS else 'OTHER'} {route}"
        idx = next((i for i, b in enumerate(BUCKETS_MS) if ms <= b), len(BUCKETS_MS))
        with self._lock:
            s = self._routes.setdefault(key, RouteStats())
            s.count += 1
            cls = f"{status // 100}xx"
            s.statuses[cls] = s.statuses.get(cls, 0) + 1
            s.latency_buckets[idx] += 1
            s.total_ms += ms

    def snapshot(self) -> dict[str, object]:
        with self._lock:
            routes = {
                k: {
                    "count": v.count,
                    "statuses": dict(sorted(v.statuses.items())),
                    "latency_ms_buckets": {
                        **{f"le_{b}": n for b, n in zip(BUCKETS_MS, v.latency_buckets, strict=False)},
                        "gt_5000": v.latency_buckets[-1],
                    },
                    "mean_ms": round(v.total_ms / v.count, 2) if v.count else 0.0,
                }
                for k, v in sorted(self._routes.items())
            }
        return {"uptime_seconds": round(time.time() - self.started), "routes": routes}
