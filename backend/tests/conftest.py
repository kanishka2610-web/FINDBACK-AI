"""Pytest isolation fixture preventing unit tests from calling live Firebase or Gemini."""

from __future__ import annotations

import pytest

from app.core import firebase as firebase_module
from app.core.config import get_settings
from app.core.rate_limit import get_rate_limiter


@pytest.fixture(autouse=True)
def isolate_unit_test_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    """Keep unit tests deterministic and offline even when backend/.env holds live keys."""
    monkeypatch.setenv("FIREBASE_SERVICE_ACCOUNT_PATH", "")
    monkeypatch.setenv("FIREBASE_SERVICE_ACCOUNT_JSON", "")
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "")
    monkeypatch.setenv("FIREBASE_STORAGE_BUCKET", "")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("ENABLE_FIREBASE_STORAGE", "false")
    firebase_module._firebase_app = None
    get_settings.cache_clear()
    get_rate_limiter().reset()
