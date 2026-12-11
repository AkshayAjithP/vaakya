import os
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse
import httpx
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import sessionmaker
from app.core.config import Settings, get_settings
from app.core.security import sign_oauth_state_payload
from app.db.models import ApprovedUser, AuthAuditLog, CorrectionHistory, User, UserSession
from app.db.session import get_db
from app.main import app
from app.services.allowlist_service import restore_user_access, revoke_user_access
from app.services.google_oidc_service import (
    GoogleIdentity,
    GoogleOIDCError,
    exchange_code_and_verify_id_token,
    verify_google_id_token_claims,
)

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://akshay@localhost:5432/akshara_spudatha_test",
)


@pytest.fixture(scope="module")
def pg_oidc_session_factory():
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


@pytest.fixture()
def oidc_client(pg_oidc_session_factory, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-google-client-id.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "test-google-client-secret")
    monkeypatch.setenv("GOOGLE_REDIRECT_URI", "http://testserver/api/v1/auth/google/callback")
    monkeypatch.setenv("ALLOW_PASSWORD_AUTH", "false")
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-secret-key-at-least-32-chars-long")
    get_settings.cache_clear()

    def override_get_db():
        db = pg_oidc_session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app, follow_redirects=False) as c:
            yield c, pg_oidc_session_factory
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def _initiate_google_login(client: TestClient) -> tuple[str, str, dict]:
    res = client.get("/api/v1/auth/google/login")
    assert res.status_code == 302
    location = res.headers["location"]
    parsed = urlparse(location)
    assert parsed.netloc == "accounts.google.com"
    qs = parse_qs(parsed.query)
    assert qs["client_id"] == ["test-google-client-id.apps.googleusercontent.com"]
    assert qs["redirect_uri"] == ["http://testserver/api/v1/auth/google/callback"]
    assert qs["response_type"] == ["code"]
    assert qs["scope"] == ["openid email profile"]
    assert qs["prompt"] == ["select_account"]
    assert qs["code_challenge_method"] == ["S256"]
    assert len(qs["code_challenge"][0]) > 20
    state = qs["state"][0]
    nonce = qs["nonce"][0]
    return state, nonce, qs


def test_google_oidc_state_validation_and_expired_state(oidc_client):
    client, SessionLocal = oidc_client

    # Missing state cookie
    res_missing = client.get("/api/v1/auth/google/callback?code=abc&state=xyz")
    assert res_missing.status_code == 302
    assert res_missing.headers["location"] == "/?auth_error=invalid_state"

    # Mismatched state
    state, _nonce, _qs = _initiate_google_login(client)
    res_mismatch = client.get(f"/api/v1/auth/google/callback?code=abc&state={state}-tampered")
    assert res_mismatch.status_code == 302
    assert res_mismatch.headers["location"] == "/?auth_error=invalid_state"

    # Expired state cookie
    expired_cookie = sign_oauth_state_payload(
        {
            "state": "s1",
            "nonce": "n1",
            "code_verifier": "v1",
            "exp": datetime.now(timezone.utc).timestamp() - 10,
        }
    )
    client.cookies.set("akshara_oauth_state", expired_cookie)
    res_expired = client.get("/api/v1/auth/google/callback?code=abc&state=s1")
    assert res_expired.status_code == 302
    assert res_expired.headers["location"] == "/?auth_error=invalid_state"

    # OAuth cancelled by user
    res_cancel = client.get("/api/v1/auth/google/callback?error=access_denied")
    assert res_cancel.status_code == 302
    assert res_cancel.headers["location"] == "/?auth_error=oauth_cancelled"

    with SessionLocal() as db:
        audits = db.scalars(
            select(AuthAuditLog).where(AuthAuditLog.event_type == "login_failed_invalid_token")
        ).all()
        assert len(audits) >= 3
        for log in audits:
            assert "abc" not in (log.detail or "")
            assert "test-google-client-secret" not in (log.detail or "")


def test_google_id_token_claim_verification(monkeypatch):
    def _mock_claims(claims: dict):
        monkeypatch.setattr(
            "app.services.google_oidc_service.google_id_token.verify_oauth2_token",
            lambda _tok, _req, audience, **_kwargs: claims,
        )

    base_claims = {
        "iss": "https://accounts.google.com",
        "aud": "client-1",
        "nonce": "nonce-123",
        "email_verified": True,
        "sub": "sub-abc",
        "email": "User@Example.COM ",
        "name": "Test User",
    }
    _mock_claims(base_claims)
    identity = verify_google_id_token_claims(
        "raw-jwt", client_id="client-1", expected_nonce="nonce-123"
    )
    assert identity == GoogleIdentity(sub="sub-abc", email="user@example.com", full_name="Test User")

    for bad_override in (
        {"iss": "https://evil.example.com"},
        {"aud": "other-client"},
        {"nonce": "wrong-nonce"},
        {"email_verified": False},
        {"sub": ""},
        {"email": ""},
    ):
        _mock_claims({**base_claims, **bad_override})
        with pytest.raises(GoogleOIDCError):
            verify_google_id_token_claims(
                "raw-jwt", client_id="client-1", expected_nonce="nonce-123"
            )


@pytest.mark.anyio
async def test_pkce_code_verifier_sent_in_token_exchange(monkeypatch):
    captured = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["form"] = parse_qs(request.content.decode("utf-8"))
        return httpx.Response(200, json={"id_token": "mock-id-token"})

    monkeypatch.setattr(
        "app.services.google_oidc_service.google_id_token.verify_oauth2_token",
        lambda _tok, _req, audience, **_kwargs: {
            "iss": "accounts.google.com",
            "aud": audience,
            "nonce": "n-pkce",
            "email_verified": True,
            "sub": "sub-pkce",
            "email": "pkce@example.com",
            "name": "PKCE User",
        },
    )

    settings = Settings(
        google_client_id="cid",
        google_client_secret="csecret",
        google_redirect_uri="http://testserver/api/v1/auth/google/callback",
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http_client:
        identity = await exchange_code_and_verify_id_token(
            code="auth-code-1",
            code_verifier="verifier-xyz",
            expected_nonce="n-pkce",
            settings=settings,
            http_client=http_client,
        )

    assert identity.email == "pkce@example.com"
    assert captured["form"]["code_verifier"] == ["verifier-xyz"]
    assert captured["form"]["grant_type"] == ["authorization_code"]


def test_allowlist_enforcement_and_audit_logging(oidc_client, monkeypatch):
    client, SessionLocal = oidc_client

    # 1. Unapproved user rejected; no User or UserSession created
    state, nonce, _ = _initiate_google_login(client)

    async def fake_exchange_unapproved(**_kwargs):
        return GoogleIdentity(sub="sub-unapproved", email="stranger@example.com", full_name="Stranger")

    monkeypatch.setattr(
        "app.api.routes.auth.exchange_code_and_verify_id_token", fake_exchange_unapproved
    )
    res_denied = client.get(f"/api/v1/auth/google/callback?code=c1&state={state}")
    assert res_denied.status_code == 302
    assert res_denied.headers["location"] == "/?auth_error=access_restricted"
    assert "akshara_session" not in client.cookies

    with SessionLocal() as db:
        assert db.scalar(select(User).where(User.email == "stranger@example.com")) is None
        audit = db.scalar(
            select(AuthAuditLog).where(AuthAuditLog.email == "stranger@example.com")
        )
        assert audit is not None
        assert audit.event_type == "login_denied_not_allowlisted"

    # 2. Disabled allowlist user rejected
    with SessionLocal() as db:
        db.add(ApprovedUser(email="disabled@example.com", is_active=False, is_admin=False))
        db.commit()

    state, _, _ = _initiate_google_login(client)

    async def fake_exchange_disabled(**_kwargs):
        return GoogleIdentity(sub="sub-disabled", email="disabled@example.com", full_name="Disabled")

    monkeypatch.setattr(
        "app.api.routes.auth.exchange_code_and_verify_id_token", fake_exchange_disabled
    )
    res_dis = client.get(f"/api/v1/auth/google/callback?code=c2&state={state}")
    assert res_dis.status_code == 302
    assert res_dis.headers["location"] == "/?auth_error=account_disabled"

    with SessionLocal() as db:
        audit = db.scalar(
            select(AuthAuditLog).where(
                AuthAuditLog.email == "disabled@example.com",
                AuthAuditLog.event_type == "login_denied_disabled",
            )
        )
        assert audit is not None

    # 3. Approved active admin signs in -> session issued, role synced
    with SessionLocal() as db:
        db.add(ApprovedUser(email="approved.admin@example.com", is_active=True, is_admin=True))
        db.commit()

    state, _, _ = _initiate_google_login(client)

    async def fake_exchange_ok(**_kwargs):
        return GoogleIdentity(
            sub="sub-admin-1", email="approved.admin@example.com", full_name="Approved Admin"
        )

    monkeypatch.setattr("app.api.routes.auth.exchange_code_and_verify_id_token", fake_exchange_ok)
    res_ok = client.get(f"/api/v1/auth/google/callback?code=c3&state={state}")
    assert res_ok.status_code == 302
    assert res_ok.headers["location"] == "/"
    assert "akshara_session" in client.cookies

    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == "approved.admin@example.com"
    assert me.json()["role"] == "admin"


def test_google_linking_preserves_data_and_rejects_sub_mismatch(oidc_client, monkeypatch):
    client, SessionLocal = oidc_client
    with SessionLocal() as db:
        db.add(ApprovedUser(email="legacy.linked@example.com", is_active=True, is_admin=False))
        legacy_user = User(
            email="legacy.linked@example.com",
            full_name="Legacy Linked",
            password_hash="argon2-hash",
            google_sub=None,
            auth_provider="password",
            role="user",
            is_active=True,
        )
        db.add(legacy_user)
        db.flush()
        db.add(
            CorrectionHistory(
                user_id=legacy_user.id,
                original_text="old text",
                grammar_only="Old text.",
                selected_tones=[],
                tone_results=[],
                model_used="mock",
                is_mock=True,
            )
        )
        db.commit()
        legacy_id = legacy_user.id

    state, _, _ = _initiate_google_login(client)

    async def fake_link(**_kwargs):
        return GoogleIdentity(
            sub="sub-legacy-1", email="legacy.linked@example.com", full_name="Legacy Linked"
        )

    monkeypatch.setattr("app.api.routes.auth.exchange_code_and_verify_id_token", fake_link)
    res_link = client.get(f"/api/v1/auth/google/callback?code=c4&state={state}")
    assert res_link.status_code == 302
    assert res_link.headers["location"] == "/"

    with SessionLocal() as db:
        refreshed = db.get(User, legacy_id)
        assert refreshed is not None
        assert refreshed.google_sub == "sub-legacy-1"
        assert len(refreshed.correction_histories) == 1

    # Different google_sub for same email must be rejected
    client.cookies.clear()
    state, _, _ = _initiate_google_login(client)

    async def fake_mismatch(**_kwargs):
        return GoogleIdentity(
            sub="sub-attacker-999", email="legacy.linked@example.com", full_name="Attacker"
        )

    monkeypatch.setattr("app.api.routes.auth.exchange_code_and_verify_id_token", fake_mismatch)
    res_mismatch = client.get(f"/api/v1/auth/google/callback?code=c5&state={state}")
    assert res_mismatch.status_code == 302
    assert res_mismatch.headers["location"] == "/?auth_error=identity_mismatch"


def test_session_revocation_and_ai_endpoint_authorization(oidc_client, monkeypatch):
    client, SessionLocal = oidc_client

    # Public health remains accessible
    assert client.get("/health").status_code == 200
    assert client.get("/api/v1/health").status_code == 200

    # All AI endpoints reject unauthenticated requests with 401
    for path, body in (
        ("/api/v1/correct", {"text": "Hello world.", "tones": []}),
        ("/api/v1/transform", {"text": "Hello world.", "operation": "rephrase"}),
        ("/api/v1/explain", {"original_text": "He go.", "corrected_text": "He goes."}),
        ("/api/v1/email/generate", {"topic": "Leave", "key_points": "Off tomorrow", "tone": "professional"}),
        ("/api/v1/smart-reply", {"incoming_message": "Status?", "intended_reply": "Done", "tone": "professional"}),
        ("/api/v1/translate", {"text": "Hello", "target_language": "hindi"}),
    ):
        assert client.post(path, json=body).status_code == 401

    # Sign in approved user
    with SessionLocal() as db:
        db.add(ApprovedUser(email="ai.user@example.com", is_active=True, is_admin=False))
        db.commit()

    state, _, _ = _initiate_google_login(client)

    async def fake_ai_user(**_kwargs):
        return GoogleIdentity(sub="sub-ai-1", email="ai.user@example.com", full_name="AI User")

    monkeypatch.setattr("app.api.routes.auth.exchange_code_and_verify_id_token", fake_ai_user)
    assert client.get(f"/api/v1/auth/google/callback?code=c6&state={state}").status_code == 302

    # Authenticated approved user can call AI endpoints
    assert client.post("/api/v1/correct", json={"text": "She go home.", "tones": []}).status_code == 200
    assert (
        client.post(
            "/api/v1/smart-reply",
            json={"incoming_message": "Status?", "intended_reply": "Completed", "tone": "professional"},
        ).status_code
        == 200
    )

    # Immediate revocation invalidates existing session
    with SessionLocal() as db:
        revoked = revoke_user_access(db, email="ai.user@example.com", reason="Admin disabled")
        assert revoked >= 1

    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.post("/api/v1/correct", json={"text": "She go home.", "tones": []}).status_code == 401

    # Re-enabling does NOT restore old revoked sessions
    with SessionLocal() as db:
        restore_user_access(db, email="ai.user@example.com")
    assert client.get("/api/v1/auth/me").status_code == 401


def test_password_auth_disabled_by_default_and_production_guard(oidc_client):
    client, SessionLocal = oidc_client

    reg = client.post(
        "/api/v1/auth/register",
        json={"email": "pw@example.com", "full_name": "PW User", "password": "Password123"},
    )
    assert reg.status_code == 403
    assert "Google" in reg.json()["detail"]

    login = client.post(
        "/api/v1/auth/login",
        json={"email": "pw@example.com", "password": "Password123"},
    )
    assert login.status_code == 403
    assert "Google" in login.json()["detail"]

    with SessionLocal() as db:
        assert db.scalar(select(User).where(User.email == "pw@example.com")) is None

    with pytest.raises(ValueError, match="ALLOW_PASSWORD_AUTH"):
        Settings(
            environment="production",
            auth_secret_key="x" * 48,
            auth_cookie_secure=True,
            database_url="postgresql+psycopg://user:pass@ep-neon.aws.neon.tech/db?sslmode=require",
            use_mock_ai=True,
            allow_password_auth=True,
        ).validate_production_config()


def test_google_oidc_settings_strip_trailing_whitespace():
    s = Settings(
        google_client_id="  cid-123.apps.googleusercontent.com\n",
        google_client_secret="secret-456\n",
        google_redirect_uri=" http://localhost:5173/api/v1/auth/google/callback \n",
    )
    assert s.google_client_id == "cid-123.apps.googleusercontent.com"
    assert s.google_client_secret == "secret-456"
    assert s.google_redirect_uri == "http://localhost:5173/api/v1/auth/google/callback"


def test_google_token_exchange_invalid_client_redirects_to_invalid_token(
    oidc_client, monkeypatch
):
    client, _ = oidc_client
    state, _, _ = _initiate_google_login(client)

    async def fake_exchange_401(**_kwargs):
        from app.services.google_oidc_service import GoogleOIDCError

        raise GoogleOIDCError("Google authorization code exchange failed.")

    monkeypatch.setattr(
        "app.api.routes.auth.exchange_code_and_verify_id_token", fake_exchange_401
    )
    res = client.get(f"/api/v1/auth/google/callback?code=c-bad&state={state}")
    assert res.status_code == 302
    assert res.headers["location"] == "/?auth_error=invalid_token"
