import os
import uuid
from datetime import datetime, timedelta, timezone
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from app.db.models import ApprovedUser, AuthAuditLog, User, UserSession

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://akshay@localhost:5432/akshara_spudatha_test",
)


@pytest.fixture(scope="module")
def pg_schema_session_factory():
    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))

    alembic_cfg = Config("alembic.ini")
    original_db_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = TEST_DATABASE_URL
    try:
        from app.core.config import get_settings

        get_settings.cache_clear()
        command.upgrade(alembic_cfg, "55272ed4cbd5")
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
    yield engine, SessionLocal
    engine.dispose()


def test_migration_upgrade_and_downgrade(pg_schema_session_factory):
    engine, _ = pg_schema_session_factory
    inspector = inspect(engine)

    tables = set(inspector.get_table_names())
    assert "approved_users" in tables
    assert "auth_audit_logs" in tables

    user_cols = {c["name"]: c for c in inspector.get_columns("users")}
    assert user_cols["password_hash"]["nullable"] is True
    assert "google_sub" in user_cols
    assert "auth_provider" in user_cols
    assert "role" in user_cols

    alembic_cfg = Config("alembic.ini")
    original_db_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = TEST_DATABASE_URL
    try:
        from app.core.config import get_settings

        get_settings.cache_clear()
        command.downgrade(alembic_cfg, "55272ed4cbd5")

        inspector = inspect(engine)
        tables_after_down = set(inspector.get_table_names())
        assert "approved_users" not in tables_after_down
        assert "auth_audit_logs" not in tables_after_down
        user_cols_down = {c["name"]: c for c in inspector.get_columns("users")}
        assert user_cols_down["password_hash"]["nullable"] is False
        assert "google_sub" not in user_cols_down

        command.upgrade(alembic_cfg, "head")
    finally:
        if original_db_url is not None:
            os.environ["DATABASE_URL"] = original_db_url
        else:
            os.environ.pop("DATABASE_URL", None)
        get_settings.cache_clear()


def test_google_only_user_and_password_user_compatibility(pg_schema_session_factory):
    _, SessionLocal = pg_schema_session_factory
    with SessionLocal() as db:
        google_user = User(
            email="Google.User@Example.COM ",
            full_name="Google User",
            password_hash=None,
            google_sub="google-sub-12345",
            auth_provider="google",
            role="user",
            is_active=True,
        )
        password_user = User(
            email="legacy@example.com",
            full_name="Legacy User",
            password_hash="argon2id-hash-placeholder",
            google_sub=None,
            auth_provider="password",
            role="admin",
            is_active=True,
        )
        db.add_all([google_user, password_user])
        db.commit()

        db.refresh(google_user)
        db.refresh(password_user)
        assert google_user.email == "google.user@example.com"
        assert google_user.password_hash is None
        assert google_user.role == "user"
        assert password_user.role == "admin"


def test_unique_email_and_google_sub_constraints(pg_schema_session_factory):
    _, SessionLocal = pg_schema_session_factory
    with SessionLocal() as db:
        u1 = User(
            email="unique1@example.com",
            full_name="User One",
            google_sub="sub-unique-1",
        )
        db.add(u1)
        db.commit()

        dup_email = User(
            email="UNIQUE1@example.com",
            full_name="Dup Email",
            google_sub="sub-unique-2",
        )
        db.add(dup_email)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        dup_sub = User(
            email="unique2@example.com",
            full_name="Dup Sub",
            google_sub="sub-unique-1",
        )
        db.add(dup_sub)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()


def test_invalid_role_rejected_by_check_constraint(pg_schema_session_factory):
    _, SessionLocal = pg_schema_session_factory
    with SessionLocal() as db:
        bad_user = User(
            email="badrole@example.com",
            full_name="Bad Role",
            role="superadmin",
        )
        db.add(bad_user)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()


def test_approved_user_normalization_and_states(pg_schema_session_factory):
    _, SessionLocal = pg_schema_session_factory
    with SessionLocal() as db:
        approved = ApprovedUser(
            email="  Allowed.User@Example.COM \n",
            is_active=True,
            is_admin=True,
            notes="Initial admin",
            added_by_email="  Owner@Example.COM ",
        )
        db.add(approved)
        db.commit()
        db.refresh(approved)

        assert approved.email == "allowed.user@example.com"
        assert approved.added_by_email == "owner@example.com"
        assert approved.is_active is True
        assert approved.is_admin is True

        approved.is_active = False
        db.commit()
        db.refresh(approved)
        assert approved.is_active is False

        dup = ApprovedUser(email="allowed.user@example.com")
        db.add(dup)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()


def test_audit_log_and_user_session_relationships(pg_schema_session_factory):
    _, SessionLocal = pg_schema_session_factory
    with SessionLocal() as db:
        user = User(
            email="session.audit@example.com",
            full_name="Session Audit",
            google_sub="sub-session-audit",
        )
        db.add(user)
        db.flush()

        session = UserSession(
            user_id=user.id,
            token_hash=uuid.uuid4().hex + uuid.uuid4().hex,
            expires_at=datetime.now(timezone.utc) + timedelta(hours=24),
        )
        audit = AuthAuditLog(
            email="  SESSION.AUDIT@Example.com ",
            user_id=user.id,
            event_type="login_success",
            detail="Google OIDC verified",
            ip_address="203.0.113.10",
        )
        db.add_all([session, audit])
        db.commit()

        db.refresh(user)
        assert len(user.sessions) == 1
        assert len(user.audit_logs) == 1
        assert audit.email == "session.audit@example.com"

        audit_id = audit.id
        db.delete(user)
        db.commit()

        persisted_audit = db.get(AuthAuditLog, audit_id)
        assert persisted_audit is not None
        assert persisted_audit.user_id is None
