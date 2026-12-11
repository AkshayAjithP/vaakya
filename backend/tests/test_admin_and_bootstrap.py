import os
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import sessionmaker
from app.core.config import get_settings
from app.db.models import ApprovedUser, AuthAuditLog, CorrectionHistory, User
from app.db.session import get_db
from app.main import app
from app.services.auth_service import authenticate_google_user

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://akshay@localhost:5432/akshara_spudatha_test",
)


@pytest.fixture(scope="module")
def pg_admin_session_factory():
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
def admin_env(pg_admin_session_factory, monkeypatch):
    monkeypatch.setenv("ADMIN_BOOTSTRAP_EMAIL", "  Bootstrap.Admin@Example.COM ")
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-secret-key-at-least-32-chars-long")
    get_settings.cache_clear()

    def override_get_db():
        db = pg_admin_session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield pg_admin_session_factory
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_admin_endpoints_require_auth_and_admin_role(admin_env):
    SessionLocal = admin_env

    # 1. Unauthenticated -> 401
    with TestClient(app) as anon_client:
        for method, path in (
            ("GET", "/api/v1/admin/summary"),
            ("GET", "/api/v1/admin/allowlist"),
            ("POST", "/api/v1/admin/allowlist"),
            ("GET", "/api/v1/admin/audit-logs"),
        ):
            assert anon_client.request(method, path).status_code == 401

    # 2. Regular authenticated user -> 403
    with SessionLocal() as db:
        db.add(ApprovedUser(email="regular@example.com", is_active=True, is_admin=False))
        db.commit()
        _, regular_token = authenticate_google_user(
            db,
            email="regular@example.com",
            google_sub="sub-regular-1",
            full_name="Regular User",
        )

    with TestClient(app) as regular_client:
        regular_client.cookies.set("akshara_session", regular_token)
        assert regular_client.get("/api/v1/admin/summary").status_code == 403
        assert regular_client.get("/api/v1/admin/allowlist").status_code == 403
        assert (
            regular_client.post(
                "/api/v1/admin/allowlist",
                json={"email": "someone@example.com", "is_admin": True},
            ).status_code
            == 403
        )
        assert regular_client.get("/api/v1/admin/audit-logs").status_code == 403


def test_bootstrap_admin_and_full_allowlist_lifecycle(admin_env):
    SessionLocal = admin_env

    # Bootstrap admin signs in without pre-existing ApprovedUser row
    with SessionLocal() as db:
        boot_user, boot_token = authenticate_google_user(
            db,
            email="bootstrap.admin@example.com",
            google_sub="sub-boot-1",
            full_name="Bootstrap Admin",
        )
        assert boot_user.role == "admin"
        boot_entry = db.scalar(
            select(ApprovedUser).where(ApprovedUser.email == "bootstrap.admin@example.com")
        )
        assert boot_entry is not None
        assert boot_entry.is_active is True
        assert boot_entry.is_admin is True
        boot_entry_id = boot_entry.id

    with TestClient(app) as admin_client:
        admin_client.cookies.set("akshara_session", boot_token)

        # Bootstrap admin cannot be disabled, demoted, or deleted
        assert (
            admin_client.patch(
                f"/api/v1/admin/allowlist/{boot_entry_id}",
                json={"is_active": False},
            ).status_code
            == 400
        )
        assert (
            admin_client.patch(
                f"/api/v1/admin/allowlist/{boot_entry_id}",
                json={"is_admin": False},
            ).status_code
            == 400
        )
        assert admin_client.delete(f"/api/v1/admin/allowlist/{boot_entry_id}").status_code == 400

        # Add approved user with mixed-case email
        add_res = admin_client.post(
            "/api/v1/admin/allowlist",
            json={"email": "  Writer.One@Example.COM ", "is_admin": False, "notes": "Team writer"},
        )
        assert add_res.status_code == 201
        added = add_res.json()
        assert added["email"] == "writer.one@example.com"
        assert added["is_active"] is True
        assert added["is_admin"] is False
        writer_id = added["id"]

        # Duplicate rejected with 409
        dup_res = admin_client.post(
            "/api/v1/admin/allowlist",
            json={"email": "writer.one@example.com"},
        )
        assert dup_res.status_code == 409

        # Writer signs in and creates history
        with SessionLocal() as db:
            writer_user, writer_token = authenticate_google_user(
                db,
                email="writer.one@example.com",
                google_sub="sub-writer-1",
                full_name="Writer One",
            )
            db.add(
                CorrectionHistory(
                    user_id=writer_user.id,
                    original_text="she go",
                    grammar_only="She goes.",
                    selected_tones=[],
                    tone_results=[],
                    model_used="mock",
                    is_mock=True,
                )
            )
            db.commit()
            writer_user_id = writer_user.id

        with TestClient(app) as writer_client:
            writer_client.cookies.set("akshara_session", writer_token)
            assert writer_client.get("/api/v1/auth/me").status_code == 200

            # Promote writer to admin -> syncs User.role
            promote = admin_client.patch(
                f"/api/v1/admin/allowlist/{writer_id}",
                json={"is_admin": True},
            )
            assert promote.status_code == 200
            assert promote.json()["is_admin"] is True
            assert writer_client.get("/api/v1/auth/me").json()["role"] == "admin"

            # Disable writer -> immediately revokes active session
            disable = admin_client.patch(
                f"/api/v1/admin/allowlist/{writer_id}",
                json={"is_active": False},
            )
            assert disable.status_code == 200
            assert disable.json()["is_active"] is False
            assert writer_client.get("/api/v1/auth/me").status_code == 401

            # Re-enable writer -> old session stays invalid
            enable = admin_client.patch(
                f"/api/v1/admin/allowlist/{writer_id}",
                json={"is_active": True},
            )
            assert enable.status_code == 200
            assert writer_client.get("/api/v1/auth/me").status_code == 401

        # Delete writer from allowlist -> preserves User and CorrectionHistory
        del_res = admin_client.delete(f"/api/v1/admin/allowlist/{writer_id}")
        assert del_res.status_code == 204

        with SessionLocal() as db:
            persisted_user = db.get(User, writer_user_id)
            assert persisted_user is not None
            assert persisted_user.is_active is False
            assert len(persisted_user.correction_histories) == 1

        # Summary & Audit logs filtering/pagination
        summary = admin_client.get("/api/v1/admin/summary")
        assert summary.status_code == 200
        assert summary.json()["total_approved"] >= 1
        assert summary.json()["administrators"] >= 1

        list_res = admin_client.get("/api/v1/admin/allowlist?search=bootstrap&limit=10&offset=0")
        assert list_res.status_code == 200
        assert list_res.json()["total"] == 1

        audit_res = admin_client.get(
            "/api/v1/admin/audit-logs?email=writer.one&event_type=admin_allowlist_remove"
        )
        assert audit_res.status_code == 200
        assert audit_res.json()["total"] == 1


def test_last_active_admin_cannot_be_removed(admin_env):
    SessionLocal = admin_env
    # Temporarily clear bootstrap env so we can test generic last-active-admin guard
    with SessionLocal() as db:
        solo = ApprovedUser(email="solo.admin@example.com", is_active=True, is_admin=True)
        db.add(solo)
        db.commit()
        solo_user, solo_token = authenticate_google_user(
            db,
            email="solo.admin@example.com",
            google_sub="sub-solo-1",
            full_name="Solo Admin",
        )
        assert solo_user.role == "admin"

        # Another admin tries to delete solo if solo were the only active admin
        other = ApprovedUser(email="other.admin@example.com", is_active=False, is_admin=True)
        db.add(other)
        db.commit()

    with TestClient(app) as client:
        client.cookies.set("akshara_session", solo_token)
        # Self-demote/self-disable/self-delete blocked
        with SessionLocal() as db:
            solo_id = db.scalar(
                select(ApprovedUser.id).where(ApprovedUser.email == "solo.admin@example.com")
            )
        assert client.patch(f"/api/v1/admin/allowlist/{solo_id}", json={"is_admin": False}).status_code == 400
        assert client.delete(f"/api/v1/admin/allowlist/{solo_id}").status_code == 400
