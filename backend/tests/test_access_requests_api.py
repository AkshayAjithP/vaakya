import os
import uuid
from concurrent.futures import ThreadPoolExecutor
import httpx
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.orm import sessionmaker
from app.core.config import get_settings
from app.db.models import AccessRequest, ApprovedUser, AuthAuditLog, User, UserSession
from app.db.session import get_db
from app.main import app
from app.services.auth_service import authenticate_google_user

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://akshay@localhost:5432/akshara_spudatha_test",
)


@pytest.fixture(scope="module")
def pg_access_api_factory():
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
    with SessionLocal() as db:
        db.add(ApprovedUser(email="req.admin@example.com", is_active=True, is_admin=True))
        db.add(ApprovedUser(email="req.user@example.com", is_active=True, is_admin=False))
        db.commit()
    yield SessionLocal
    engine.dispose()


@pytest.fixture()
def access_api_env(pg_access_api_factory, monkeypatch):
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-secret-key-at-least-32-chars-long")
    get_settings.cache_clear()

    def override_get_db():
        db = pg_access_api_factory()
        try:
            yield db
        finally:
            db.info.pop("rls_user_id", None)
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield pg_access_api_factory
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_public_access_request_submission_dedupe_and_notifications(
    access_api_env, monkeypatch
):
    SessionLocal = access_api_env
    sent_payloads: list[dict] = []

    class FakeResponse:
        status_code = 200

    class FakeClient:
        def __init__(self, **_kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def post(self, url, headers=None, json=None):
            sent_payloads.append({"url": url, "headers": headers, "json": json})
            return FakeResponse()

    monkeypatch.setattr("app.services.notification_service.httpx.Client", FakeClient)
    monkeypatch.setenv("RESEND_API_KEY", "re_test_key")
    monkeypatch.setenv("ACCESS_REQUEST_NOTIFICATION_FROM", "Vaakya <noreply@vaakya.test>")
    monkeypatch.setenv("APP_PUBLIC_URL", "https://vaakya.example.com")
    get_settings.cache_clear()

    expected_msg = "Your access request has been received. If approved, you will be notified."

    with TestClient(app) as client:
        # 1. Valid new submission (with mixed case + whitespace)
        res1 = client.post(
            "/api/v1/access-requests",
            json={"email": "  New.Applicant@Example.COM "},
        )
        assert res1.status_code == 202
        assert res1.json() == {"message": expected_msg}

        # 2. Duplicate pending submission -> same generic 202 response, no second email
        res2 = client.post(
            "/api/v1/access-requests",
            json={"email": "new.applicant@example.com"},
        )
        assert res2.status_code == 202
        assert res2.json() == {"message": expected_msg}

        # 3. Already actively approved email -> same generic 202 response, no request, no email
        res3 = client.post(
            "/api/v1/access-requests",
            json={"email": "req.user@example.com"},
        )
        assert res3.status_code == 202
        assert res3.json() == {"message": expected_msg}

    assert len(sent_payloads) == 1
    assert sent_payloads[0]["json"]["to"] == ["req.admin@example.com"]
    assert "new.applicant@example.com" in sent_payloads[0]["json"]["text"]
    assert "https://vaakya.example.com/?admin_tab=requests" in sent_payloads[0]["json"]["text"]

    with SessionLocal() as db:
        # Verify no User, UserSession, or ApprovedUser created for applicant
        assert db.scalar(select(User).where(User.email == "new.applicant@example.com")) is None
        assert (
            db.scalar(
                select(ApprovedUser).where(ApprovedUser.email == "new.applicant@example.com")
            )
            is None
        )
        assert db.scalar(select(func.count(UserSession.id))) == 0

        # Only 1 pending AccessRequest exists
        reqs = db.scalars(
            select(AccessRequest).where(AccessRequest.email == "new.applicant@example.com")
        ).all()
        assert len(reqs) == 1
        assert reqs[0].status == "pending"

        # Audit event recorded
        audit = db.scalar(
            select(AuthAuditLog).where(
                AuthAuditLog.email == "new.applicant@example.com",
                AuthAuditLog.event_type == "access_request_submitted",
            )
        )
        assert audit is not None


def test_public_access_request_missing_or_failing_email_still_persists_and_rate_limits(
    access_api_env, monkeypatch
):
    SessionLocal = access_api_env

    # 1. Missing Resend config still persists request
    monkeypatch.setenv("RESEND_API_KEY", "")
    monkeypatch.setenv("ACCESS_REQUEST_NOTIFICATION_FROM", "")
    get_settings.cache_clear()

    with TestClient(app) as client:
        res = client.post(
            "/api/v1/access-requests",
            json={"email": "no.email.cfg@example.com"},
        )
        assert res.status_code == 202

    # 2. Failing Resend HTTP call does not roll back stored request
    class FailingClient:
        def __init__(self, **_kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def post(self, *_args, **_kwargs):
            raise httpx.ConnectError("SMTP/HTTP down")

    monkeypatch.setattr("app.services.notification_service.httpx.Client", FailingClient)
    monkeypatch.setenv("RESEND_API_KEY", "re_test_key")
    monkeypatch.setenv("ACCESS_REQUEST_NOTIFICATION_FROM", "Vaakya <noreply@vaakya.test>")
    get_settings.cache_clear()

    with TestClient(app) as client:
        res = client.post(
            "/api/v1/access-requests",
            json={"email": "email.fail@example.com"},
        )
        assert res.status_code == 202

    with SessionLocal() as db:
        assert (
            db.scalar(
                select(AccessRequest).where(AccessRequest.email == "no.email.cfg@example.com")
            )
            is not None
        )
        assert (
            db.scalar(
                select(AccessRequest).where(AccessRequest.email == "email.fail@example.com")
            )
            is not None
        )

    # 3. Rate limiting works on public endpoint
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("RATE_LIMIT_AUTH_PER_MINUTE", "2")
    get_settings.cache_clear()

    with TestClient(app) as client:
        assert client.post("/api/v1/access-requests", json={"email": "rl1@example.com"}).status_code == 202
        assert client.post("/api/v1/access-requests", json={"email": "rl2@example.com"}).status_code == 202
        assert client.post("/api/v1/access-requests", json={"email": "rl3@example.com"}).status_code == 429


def test_concurrent_duplicate_access_requests_create_single_pending_row(
    access_api_env,
):
    SessionLocal = access_api_env

    def _submit(_idx: int) -> int:
        with TestClient(app) as c:
            r = c.post(
                "/api/v1/access-requests",
                json={"email": "concurrent.req@example.com"},
            )
            return r.status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        statuses = list(pool.map(_submit, range(4)))

    assert statuses == [202, 202, 202, 202]
    with SessionLocal() as db:
        rows = db.scalars(
            select(AccessRequest).where(AccessRequest.email == "concurrent.req@example.com")
        ).all()
        assert len(rows) == 1


def test_admin_access_request_list_approve_reject_and_concurrency(access_api_env):
    SessionLocal = access_api_env

    with SessionLocal() as db:
        _, admin_tok = authenticate_google_user(
            db,
            email="req.admin@example.com",
            google_sub="sub-req-admin",
            full_name="Req Admin",
        )
        _, user_tok = authenticate_google_user(
            db,
            email="req.user@example.com",
            google_sub="sub-req-user",
            full_name="Req User",
        )
        # Seed inactive ApprovedUser (with admin privilege) to test reactivation + privilege preservation
        db.add(
            ApprovedUser(
                email="reactivate.admin@example.com",
                is_active=False,
                is_admin=True,
                notes="Former admin",
            )
        )
        db.commit()

    with TestClient(app) as client:
        # Anonymous & non-admin denied
        assert client.get("/api/v1/admin/access-requests").status_code == 401
        client.cookies.set("akshara_session", user_tok)
        assert client.get("/api/v1/admin/access-requests").status_code == 403

        # Submit requests to review
        client.cookies.clear()
        assert client.post("/api/v1/access-requests", json={"email": "approve.new@example.com"}).status_code == 202
        assert client.post("/api/v1/access-requests", json={"email": "reactivate.admin@example.com"}).status_code == 202
        assert client.post("/api/v1/access-requests", json={"email": "reject.me@example.com"}).status_code == 202

        client.cookies.set("akshara_session", admin_tok)

        # List, filter, search, pagination
        listed = client.get("/api/v1/admin/access-requests?status=pending&limit=2&offset=0")
        assert listed.status_code == 200
        data = listed.json()
        assert len(data["items"]) == 2
        assert data["pending_count"] >= 3

        searched = client.get("/api/v1/admin/access-requests?search=reject.me")
        assert searched.status_code == 200
        reject_id = searched.json()["items"][0]["id"]

        approve_new_id = client.get(
            "/api/v1/admin/access-requests?search=approve.new"
        ).json()["items"][0]["id"]
        reactivate_id = client.get(
            "/api/v1/admin/access-requests?search=reactivate.admin"
        ).json()["items"][0]["id"]

        # Approve new user -> creates ApprovedUser(is_active=True, is_admin=False)
        app_res = client.post(f"/api/v1/admin/access-requests/{approve_new_id}/approve")
        assert app_res.status_code == 200
        assert app_res.json()["status"] == "approved"
        assert app_res.json()["reviewed_by_email"] == "req.admin@example.com"

        # Repeated approval -> 409 Conflict
        assert (
            client.post(f"/api/v1/admin/access-requests/{approve_new_id}/approve").status_code
            == 409
        )

        # Approve inactive admin -> reactivates and preserves is_admin=True
        react_res = client.post(f"/api/v1/admin/access-requests/{reactivate_id}/approve")
        assert react_res.status_code == 200

        # Reject with reason
        rej_res = client.post(
            f"/api/v1/admin/access-requests/{reject_id}/reject",
            json={"rejection_reason": "External domain not permitted"},
        )
        assert rej_res.status_code == 200
        assert rej_res.json()["status"] == "rejected"
        assert rej_res.json()["rejection_reason"] == "External domain not permitted"

        # Repeated rejection -> 409 Conflict
        assert (
            client.post(f"/api/v1/admin/access-requests/{reject_id}/reject").status_code
            == 409
        )

        # Unknown request ID -> 404
        assert (
            client.post(f"/api/v1/admin/access-requests/{uuid.uuid4()}/approve").status_code
            == 404
        )

        # Rejected user can resubmit a new pending request
        client.cookies.clear()
        assert client.post("/api/v1/access-requests", json={"email": "reject.me@example.com"}).status_code == 202

        client.cookies.set("akshara_session", admin_tok)
        resubmitted = client.get(
            "/api/v1/admin/access-requests?status=pending&search=reject.me"
        ).json()["items"]
        assert len(resubmitted) == 1
        race_id = resubmitted[0]["id"]

        # Concurrent approve vs reject on same pending request -> exactly one 200, one 409
        def _race(action: str) -> int:
            with TestClient(app) as c:
                c.cookies.set("akshara_session", admin_tok)
                if action == "approve":
                    return c.post(f"/api/v1/admin/access-requests/{race_id}/approve").status_code
                return c.post(f"/api/v1/admin/access-requests/{race_id}/reject").status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            race_codes = sorted(pool.map(_race, ["approve", "reject"]))
        assert race_codes == [200, 409]

    with SessionLocal() as db:
        new_app = db.scalar(
            select(ApprovedUser).where(ApprovedUser.email == "approve.new@example.com")
        )
        assert new_app is not None
        assert new_app.is_active is True
        assert new_app.is_admin is False

        react_app = db.scalar(
            select(ApprovedUser).where(ApprovedUser.email == "reactivate.admin@example.com")
        )
        assert react_app is not None
        assert react_app.is_active is True
        assert react_app.is_admin is True

        assert (
            db.scalar(
                select(AuthAuditLog).where(
                    AuthAuditLog.email == "approve.new@example.com",
                    AuthAuditLog.event_type == "access_request_approved",
                )
            )
            is not None
        )
        assert (
            db.scalar(
                select(AuthAuditLog).where(
                    AuthAuditLog.email == "reject.me@example.com",
                    AuthAuditLog.event_type == "access_request_rejected",
                )
            )
            is not None
        )
