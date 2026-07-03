from __future__ import annotations

"""
In-process request metrics for the admin analytics view.

What it tracks (since server start, cumulative):
    - per-endpoint request counts and error counts
    - per-endpoint latency samples (recent), used to compute p50 / p95
    - summary cache hits vs misses (from the /summary `cached` flag)

These are kept in memory with a lock (FastAPI runs sync endpoints in a threadpool,
so multiple threads may record at once). They reset when the server restarts - for
durable history you would persist to SQLite, noted as a future step.
"""

import threading
from collections import defaultdict, deque
from datetime import datetime, timezone

_LOCK = threading.Lock()
_STARTED_AT = datetime.now(timezone.utc).isoformat()
_MAX_LATENCY_SAMPLES = 500

_counts: dict[str, int] = defaultdict(int)
_errors: dict[str, int] = defaultdict(int)
_latencies: dict[str, deque] = defaultdict(lambda: deque(maxlen=_MAX_LATENCY_SAMPLES))

_cache_hits = 0
_cache_misses = 0


def record_request(endpoint: str, latency_ms: float, is_error: bool) -> None:
    """Record one handled request (called by the timing middleware)."""
    with _LOCK:
        _counts[endpoint] += 1
        if is_error:
            _errors[endpoint] += 1
        _latencies[endpoint].append(latency_ms)


def record_cache(hit: bool) -> None:
    """Record a summary cache outcome (True = served from store, False = recomputed)."""
    global _cache_hits, _cache_misses
    with _LOCK:
        if hit:
            _cache_hits += 1
        else:
            _cache_misses += 1


def _percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(len(ordered) - 1, int(round((pct / 100.0) * (len(ordered) - 1))))
    return round(ordered[idx], 1)


def snapshot() -> dict:
    """Return a point-in-time aggregate of all recorded request metrics."""
    with _LOCK:
        endpoints: dict[str, dict] = {}
        total_requests = 0
        total_errors = 0
        for endpoint, count in _counts.items():
            samples = list(_latencies[endpoint])
            endpoints[endpoint] = {
                "requests": count,
                "errors": _errors[endpoint],
                "latency_ms_p50": _percentile(samples, 50),
                "latency_ms_p95": _percentile(samples, 95),
            }
            total_requests += count
            total_errors += _errors[endpoint]

        cache_total = _cache_hits + _cache_misses
        hit_rate = round(_cache_hits / cache_total, 3) if cache_total else 0.0
        return {
            "started_at": _STARTED_AT,
            "total_requests": total_requests,
            "total_errors": total_errors,
            "endpoints": endpoints,
            "summary_cache": {
                "hits": _cache_hits,
                "misses": _cache_misses,
                "hit_rate": hit_rate,
            },
        }
