import os
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from app.core.config import get_settings
from app.core.security import hash_password, verify_password
from app.db.models import ApprovedUser
from app.db.session import get_db
from app.main import app

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://akshay@localhost:5432/akshara_spudatha_test",
)


@pytest.fixture(scope="module")
def pg_test_session_factory():
    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    # Reset public schema and verify Alembic migrations from scratch
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))

    alembic_cfg = Config("alembic.ini")
    original_db_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = TEST_DATABASE_URL
    try:
        from app.core.config import get_settings

        get_settings.cache_clear()
        command.upgrade(alembic_cfg, "head")
    finally:
        if original_db_url is not None:
            os.environ["DATABASE_URL"] = original_db_url
        else:
            os.environ.pop("DATABASE_URL", None)
        get_settings.cache_clear()

    SessionLocal = sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )
    with SessionLocal() as db:
        for email in ("alice@example.com", "usera@example.com", "userb@example.com"):
            db.add(ApprovedUser(email=email, is_active=True, is_admin=False))
        db.commit()
    yield SessionLocal
    engine.dispose()


@pytest.fixture()
def db_client(pg_test_session_factory, monkeypatch):
    monkeypatch.setenv("ALLOW_PASSWORD_AUTH", "true")
    get_settings.cache_clear()

    def override_get_db():
        db = pg_test_session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as c:
            yield c
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_argon2id_password_hashing():
    hashed = hash_password("SecurePass123")
    assert hashed.startswith("$argon2id$")
    assert verify_password("SecurePass123", hashed) is True
    assert verify_password("WrongPass123", hashed) is False


def test_protected_routes_require_authentication(db_client: TestClient):
    for method, path in (
        ("GET", "/api/v1/auth/me"),
        ("GET", "/api/v1/history"),
        ("GET", "/api/v1/saved"),
        ("GET", "/api/v1/preferences"),
        ("GET", "/api/v1/usage"),
    ):
        res = db_client.request(method, path)
        assert res.status_code == 401


def test_register_login_logout_and_invalid_credentials(db_client: TestClient):
    # Register
    reg = db_client.post(
        "/api/v1/auth/register",
        json={
            "email": "alice@example.com",
            "full_name": "Alice Writer",
            "password": "Password123",
        },
    )
    assert reg.status_code == 201
    assert reg.json()["user"]["email"] == "alice@example.com"

    # Duplicate email rejected
    dup = db_client.post(
        "/api/v1/auth/register",
        json={
            "email": "alice@example.com",
            "full_name": "Alice Duplicate",
            "password": "Password123",
        },
    )
    assert dup.status_code == 409

    # Current user works
    me = db_client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == "alice@example.com"

    # Logout revokes session
    out = db_client.post("/api/v1/auth/logout")
    assert out.status_code == 200
    assert db_client.get("/api/v1/auth/me").status_code == 401

    # Invalid password rejected
    bad_login = db_client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "WrongPassword1"},
    )
    assert bad_login.status_code == 401

    # Valid login restores session
    good_login = db_client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "Password123"},
    )
    assert good_login.status_code == 200
    assert db_client.get("/api/v1/auth/me").status_code == 200


def test_history_persistence_search_filter_usage_and_isolation(
    pg_test_session_factory,
    monkeypatch,
):
    monkeypatch.setenv("ALLOW_PASSWORD_AUTH", "true")
    get_settings.cache_clear()

    def override_get_db():
        db = pg_test_session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client_a, TestClient(app) as client_b:
            # Register User A and User B
            assert (
                client_a.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "usera@example.com",
                        "full_name": "User A",
                        "password": "Password123",
                    },
                ).status_code
                == 201
            )
            assert (
                client_b.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "userb@example.com",
                        "full_name": "User B",
                        "password": "Password123",
                    },
                ).status_code
                == 201
            )

            # User A runs grammar correction, transform, and explain
            c_res = client_a.post(
                "/api/v1/correct",
                json={
                    "text": "I am not feeling good, can I take a leave tomorrow and Friday?",
                    "tones": ["natural", "polite"],
                },
            )
            assert c_res.status_code == 200

            t_res = client_a.post(
                "/api/v1/transform",
                json={
                    "text": "Please review the budget proposal.",
                    "operation": "custom",
                    "instructions": "Make this sound warm.",
                },
            )
            assert t_res.status_code == 200

            e_res = client_a.post(
                "/api/v1/explain",
                json={
                    "original_text": "she go to office",
                    "corrected_text": "She goes to office.",
                },
            )
            assert e_res.status_code == 200

            # History list for User A has 3 records
            hist = client_a.get("/api/v1/history")
            assert hist.status_code == 200
            assert hist.json()["total"] == 3
            record_id = hist.json()["items"][0]["id"]

            # Search & operation filter
            search_hist = client_a.get("/api/v1/history?search=budget")
            assert search_hist.json()["total"] == 1
            assert search_hist.json()["items"][0]["operation"] == "custom"

            op_hist = client_a.get("/api/v1/history?operation=grammar_correction")
            assert op_hist.json()["total"] == 1

            # User B cannot see or delete User A's history
            assert client_b.get("/api/v1/history").json()["total"] == 0
            assert client_b.get(f"/api/v1/history/{record_id}").status_code == 404
            assert client_b.delete(f"/api/v1/history/{record_id}").status_code == 404

            # Usage tracking for User A
            usage = client_a.get("/api/v1/usage")
            assert usage.status_code == 200
            assert usage.json()["total_requests"] == 3
            assert usage.json()["total_known_cost"] is None  # Mock never invents cost

            # Saved results for User A + isolation
            saved = client_a.post(
                "/api/v1/saved",
                json={
                    "source_type": "grammar_only",
                    "title": "Grammar Only",
                    "original_text": "she go",
                    "result_text": "She goes.",
                    "model_used": "mock",
                },
            )
            assert saved.status_code == 201
            saved_id = saved.json()["id"]
            assert client_a.get("/api/v1/saved?search=She").json()["total"] == 1
            assert client_b.delete(f"/api/v1/saved/{saved_id}").status_code == 404
            assert client_a.delete(f"/api/v1/saved/{saved_id}").status_code == 204

            # Preferences for User A
            prefs = client_a.get("/api/v1/preferences")
            assert prefs.status_code == 200
            assert "openrouter_api_key" not in prefs.text

            updated_prefs = client_a.put(
                "/api/v1/preferences",
                json={
                    "preferred_tones": ["concise", "formal"],
                    "default_mode": "improve_clarity",
                    "preferred_model": "meta/muse-ember-1.1:free",
                    "auto_explain": True,
                    "compact_view": True,
                },
            )
            assert updated_prefs.status_code == 200
            assert updated_prefs.json()["preferred_tones"] == ["concise", "formal"]
            assert updated_prefs.json()["default_mode"] == "improve_clarity"

            # User A deletes own history record
            assert client_a.delete(f"/api/v1/history/{record_id}").status_code == 204
    finally:
        app.dependency_overrides.clear()
