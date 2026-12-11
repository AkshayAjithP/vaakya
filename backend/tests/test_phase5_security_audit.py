import os
from urllib.parse import parse_qs, urlparse
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import sessionmaker
from app.core.config import get_settings
from app.core.security import sign_oauth_state_payload, verify_oauth_state_payload
from app.db.models import ApprovedUser, UserSession
from app.db.session import get_db
from app.main import app
from app.services.allowlist_service import revoke_user_access
from app.services.auth_service import authenticate_google_user
from app.services.google_oidc_service import GoogleIdentity

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://akshay@localhost:5432/akshara_spudatha_test",
)


@pytest.fixture(scope="module")
def pg_audit_session_factory():
    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))

    alembic_cfg = Config("alembic.ini")
    original_db_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = TEST_DATABASE_URL
    try:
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
    yield SessionLocal
    engine.dispose()


def test_oauth_state_cookie_is_encrypted_and_tamper_proof(monkeypatch):
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-secret-key-at-least-32-chars-long")
    get_settings.cache_clear()
    try:
        token = sign_oauth_state_payload(
            {
                "state": "secret-state-xyz",
                "nonce": "secret-nonce-abc",
                "code_verifier": "secret-pkce-verifier-999",
                "exp": 9999999999,
            }
        )
        assert "secret-state-xyz" not in token
        assert "secret-nonce-abc" not in token
        assert "secret-pkce-verifier-999" not in token

        decoded = verify_oauth_state_payload(token)
        assert decoded is not None
        assert decoded["code_verifier"] == "secret-pkce-verifier-999"

        # Tampered token rejected
        tampered = token[:-4] + ("AAAA" if token[-4:] != "AAAA" else "BBBB")
        assert verify_oauth_state_payload(tampered) is None
    finally:
        get_settings.cache_clear()


def test_oauth_callback_replay_rejected(pg_audit_session_factory, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-cid")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "test-csecret")
    monkeypatch.setenv("GOOGLE_REDIRECT_URI", "http://testserver/api/v1/auth/google/callback")
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-secret-key-at-least-32-chars-long")
    get_settings.cache_clear()

    def override_get_db():
        db = pg_audit_session_factory()
        try:
            yield db
        finally:
            db.close()

    with pg_audit_session_factory() as db:
        db.add(ApprovedUser(email="replay@example.com", is_active=True, is_admin=False))
        db.commit()

    async def fake_exchange(**_kwargs):
        return GoogleIdentity(sub="sub-replay-1", email="replay@example.com", full_name="Replay")

    monkeypatch.setattr("app.api.routes.auth.exchange_code_and_verify_id_token", fake_exchange)
    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestClient(app, follow_redirects=False) as client:
            login_res = client.get("/api/v1/auth/google/login")
            state = parse_qs(urlparse(login_res.headers["location"]).query)["state"][0]
            saved_state_cookie = client.cookies.get("akshara_oauth_state")
            assert saved_state_cookie

            first = client.get(f"/api/v1/auth/google/callback?code=once&state={state}")
            assert first.status_code == 302
            assert first.headers["location"] == "/"

            # Replay exact same state cookie & callback URL
            client.cookies.clear()
            client.cookies.set("akshara_oauth_state", saved_state_cookie)
            replay = client.get(f"/api/v1/auth/google/callback?code=once&state={state}")
            assert replay.status_code == 302
            assert replay.headers["location"] == "/?auth_error=invalid_state"
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_persistent_bootstrap_prevents_second_bootstrap_admin(pg_audit_session_factory, monkeypatch):
    monkeypatch.setenv("ADMIN_BOOTSTRAP_EMAIL", "first.boot@example.com")
    get_settings.cache_clear()
    try:
        with pg_audit_session_factory() as db:
            u1, _ = authenticate_google_user(
                db,
                email="first.boot@example.com",
                google_sub="sub-first-boot",
                full_name="First Boot",
            )
            assert u1.role == "admin"

        # Changing ADMIN_BOOTSTRAP_EMAIL later must NOT bootstrap a second account
        monkeypatch.setenv("ADMIN_BOOTSTRAP_EMAIL", "second.boot@example.com")
        get_settings.cache_clear()
        with pg_audit_session_factory() as db:
            from app.services.auth_service import AllowlistDeniedError

            with pytest.raises(AllowlistDeniedError):
                authenticate_google_user(
                    db,
                    email="second.boot@example.com",
                    google_sub="sub-second-boot",
                    full_name="Second Boot",
                )
    finally:
        get_settings.cache_clear()


def test_multiple_active_sessions_revoked_together(pg_audit_session_factory):
    with pg_audit_session_factory() as db:
        db.add(ApprovedUser(email="multi@example.com", is_active=True, is_admin=False))
        db.commit()

        user, tok1 = authenticate_google_user(
            db, email="multi@example.com", google_sub="sub-multi", full_name="Multi"
        )
        _, tok2 = authenticate_google_user(
            db, email="multi@example.com", google_sub="sub-multi", full_name="Multi"
        )

        active_sessions = db.scalars(
            select(UserSession).where(
                UserSession.user_id == user.id,
                UserSession.revoked_at.is_(None),
            )
        ).all()
        assert len(active_sessions) == 2

        revoked_count = revoke_user_access(db, email="multi@example.com", reason="Security lock")
        assert revoked_count == 2

        remaining = db.scalars(
            select(UserSession).where(
                UserSession.user_id == user.id,
                UserSession.revoked_at.is_(None),
            )
        ).all()
        assert len(remaining) == 0
        assert tok1 != tok2


def test_concurrent_bootstrap_advisory_lock_serializes_creation(
    pg_audit_session_factory, monkeypatch
):
    from concurrent.futures import ThreadPoolExecutor

    # Clean up any prior bootstrap rows for an isolated concurrency test
    with pg_audit_session_factory() as db:
        db.execute(
            text("DELETE FROM approved_users WHERE added_by_email = 'system-bootstrap'")
        )
        db.execute(text("DELETE FROM users WHERE email = 'concurrent.boot@example.com'"))
        db.commit()

    monkeypatch.setenv("ADMIN_BOOTSTRAP_EMAIL", "concurrent.boot@example.com")
    get_settings.cache_clear()

    def _run_login(idx: int) -> str:
        with pg_audit_session_factory() as db:
            user, _ = authenticate_google_user(
                db,
                email="concurrent.boot@example.com",
                google_sub="sub-concurrent-boot",
                full_name=f"Concurrent Boot {idx}",
            )
            return user.role

    try:
        with ThreadPoolExecutor(max_workers=4) as pool:
            roles = list(pool.map(_run_login, range(4)))
        assert roles == ["admin", "admin", "admin", "admin"]

        with pg_audit_session_factory() as db:
            boot_rows = db.scalars(
                select(ApprovedUser).where(
                    ApprovedUser.added_by_email == "system-bootstrap"
                )
            ).all()
            assert len(boot_rows) == 1
            assert boot_rows[0].email == "concurrent.boot@example.com"
    finally:
        get_settings.cache_clear()


def test_concurrent_oauth_callback_replay_single_use(
    pg_audit_session_factory, monkeypatch
):
    from concurrent.futures import ThreadPoolExecutor

    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-cid")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "test-csecret")
    monkeypatch.setenv(
        "GOOGLE_REDIRECT_URI", "http://testserver/api/v1/auth/google/callback"
    )
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-secret-key-at-least-32-chars-long")
    get_settings.cache_clear()

    def override_get_db():
        db = pg_audit_session_factory()
        try:
            yield db
        finally:
            db.close()

    with pg_audit_session_factory() as db:
        if (
            db.scalar(
                select(ApprovedUser).where(
                    ApprovedUser.email == "concurrent.replay@example.com"
                )
            )
            is None
        ):
            db.add(
                ApprovedUser(
                    email="concurrent.replay@example.com", is_active=True, is_admin=False
                )
            )
            db.commit()

    async def fake_exchange(**_kwargs):
        return GoogleIdentity(
            sub="sub-con-replay",
            email="concurrent.replay@example.com",
            full_name="Con Replay",
        )

    monkeypatch.setattr(
        "app.api.routes.auth.exchange_code_and_verify_id_token", fake_exchange
    )
    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestClient(app, follow_redirects=False) as init_client:
            login_res = init_client.get("/api/v1/auth/google/login")
            state = parse_qs(urlparse(login_res.headers["location"]).query)["state"][0]
            saved_cookie = init_client.cookies.get("akshara_oauth_state")
            assert saved_cookie

        def _hit_callback(_idx: int) -> str:
            with TestClient(app, follow_redirects=False) as c:
                c.cookies.set("akshara_oauth_state", saved_cookie)
                resp = c.get(f"/api/v1/auth/google/callback?code=once&state={state}")
                return resp.headers["location"]

        with ThreadPoolExecutor(max_workers=4) as pool:
            locations = list(pool.map(_hit_callback, range(4)))

        assert locations.count("/") == 1
        assert locations.count("/?auth_error=invalid_state") == 3
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()
