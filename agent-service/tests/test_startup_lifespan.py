"""
Startup lifespan — eager Qdrant client creation (issue #105).

Bug: `get_qdrant_client()` in app/vectorstore.py is `@lru_cache`d, but
`lru_cache` does not serialize concurrent *first* calls. On fresh boot, two
concurrent GET /corpus requests can both reach the cache miss at the same
time and both construct `QdrantClient(path=...)`. Embedded Qdrant allows only
one process/instance to hold the storage folder's file lock, so the losing
thread raises `RuntimeError: Storage folder ... is already accessed by
another instance` -> 500.

Fix under test: a FastAPI lifespan handler that calls get_qdrant_client()
once at startup, before any request threadpool threads exist, so the cache
is already populated by the time the first request arrives.

Hermetic: this test never constructs a real QdrantClient or touches
./qdrant_data on disk. We monkeypatch `app.main.get_qdrant_client` (the name
as imported into app.main, not the original in app.vectorstore) with a fake
that just records it was called. `TestClient` is used as a context manager
(`with TestClient(app):`) because that is what triggers Starlette's lifespan
startup/shutdown events — the plain `TestClient(app)` fixture used elsewhere
in this suite does NOT run lifespan.
"""
from __future__ import annotations

from fastapi.testclient import TestClient

from app import main


class _FakeQdrantClientFactory:
    """Stand-in for get_qdrant_client() that records whether it was called.

    We don't need a fake QdrantClient instance here (nothing in this test
    issues a request that would use it) -- we only care that the factory
    itself gets invoked exactly once during startup.
    """

    def __init__(self) -> None:
        self.call_count = 0

    def __call__(self):
        self.call_count += 1
        return "fake-qdrant-client"


def test_qdrant_client_created_during_lifespan_startup(monkeypatch):
    """The Qdrant client factory runs at app startup, before any request."""
    fake_factory = _FakeQdrantClientFactory()
    # Patch the name as imported into app.main so the lifespan handler (which
    # calls it via that reference) hits the fake instead of the real
    # QdrantClient constructor.
    monkeypatch.setattr(main, "get_qdrant_client", fake_factory)

    # Entering the context manager triggers Starlette's lifespan startup.
    # We assert the factory already ran before sending any request at all.
    with TestClient(main.app):
        assert fake_factory.call_count == 1
