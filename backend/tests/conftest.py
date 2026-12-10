import pytest
from app.core.config import get_settings


@pytest.fixture(autouse=True)
def force_mock_mode_for_tests(monkeypatch: pytest.MonkeyPatch):
    """Ensure test suite defaults to deterministic mock mode regardless of local .env."""
    monkeypatch.setenv("USE_MOCK_AI", "true")
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "false")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()
