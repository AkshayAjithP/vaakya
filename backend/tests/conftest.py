import uuid
from unittest.mock import MagicMock
import pytest
from app.api.dependencies import get_current_user
from app.core.config import get_settings
from app.db.models import User
from app.db.session import get_db
from app.main import app


@pytest.fixture(autouse=True)
def force_mock_mode_for_tests(monkeypatch: pytest.MonkeyPatch):
    """Ensure test suite defaults to deterministic mock mode regardless of local .env."""
    monkeypatch.setenv("USE_MOCK_AI", "true")
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "false")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.fixture
def mock_authenticated_ai_user():
    """Explicit opt-in fixture for AI unit tests that do not test auth flows directly."""
    fake_user = User(
        id=uuid.uuid4(),
        email="unit-test-user@example.com",
        full_name="Unit Test User",
        auth_provider="google",
        role="user",
        is_active=True,
    )
    mock_db = MagicMock()
    app.dependency_overrides[get_current_user] = lambda: fake_user
    app.dependency_overrides[get_db] = lambda: mock_db
    yield fake_user, mock_db
    app.dependency_overrides.clear()
