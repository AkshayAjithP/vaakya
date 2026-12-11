import os
import uuid
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from app.core.config import get_settings
from app.db.models import AccessRequest

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://akshay@localhost:5432/akshara_spudatha_test",
)


@pytest.fixture(scope="module")
def pg_access_requests_session_factory():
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
    yield engine, SessionLocal, alembic_cfg
    engine.dispose()


def test_access_requests_migration_upgrade_downgrade_and_rls_off(
    pg_access_requests_session_factory,
):
    engine, _, alembic_cfg = pg_access_requests_session_factory
    insp = inspect(engine)
    assert "access_requests" in insp.get_table_names()

    idx_names = {idx["name"] for idx in insp.get_indexes("access_requests")}
    assert "ix_access_requests_email" in idx_names
    assert "ix_access_requests_status_requested" in idx_names
    assert "uq_access_requests_pending_email" in idx_names

    check_names = {ck["name"] for ck in insp.get_check_constraints("access_requests")}
    assert "ck_access_requests_status_valid" in check_names

    with engine.connect() as conn:
        rls_enabled = conn.scalar(
            text(
                "SELECT relrowsecurity FROM pg_class WHERE relname = 'access_requests'"
            )
        )
        assert rls_enabled is False

    original_db_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = TEST_DATABASE_URL
    try:
        get_settings.cache_clear()
        command.downgrade(alembic_cfg, "9d161ab215e4")
        assert "access_requests" not in inspect(engine).get_table_names()

        command.upgrade(alembic_cfg, "head")
        assert "access_requests" in inspect(engine).get_table_names()
    finally:
        if original_db_url is not None:
            os.environ["DATABASE_URL"] = original_db_url
        else:
            os.environ.pop("DATABASE_URL", None)
        get_settings.cache_clear()


def test_access_request_constraints_normalization_and_lifecycle(
    pg_access_requests_session_factory,
):
    _, SessionLocal, _ = pg_access_requests_session_factory

    with SessionLocal() as db:
        # 1. Pending request creation + email normalization
        req = AccessRequest(email="  New.User@Example.COM ")
        db.add(req)
        db.commit()
        db.refresh(req)

        assert req.email == "new.user@example.com"
        assert req.status == "pending"
        assert req.requested_at is not None
        assert req.created_at is not None
        assert req.updated_at is not None

        # 2. Duplicate pending email prevented by partial unique index
        dup = AccessRequest(email="NEW.USER@example.com")
        db.add(dup)
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()

        # 3. Historical approved request preserved
        req_row = db.scalar(
            select(AccessRequest).where(AccessRequest.email == "new.user@example.com")
        )
        assert req_row is not None
        req_row.status = "approved"
        req_row.reviewed_by_email = "  Admin@Example.com "
        db.commit()
        assert req_row.reviewed_by_email == "admin@example.com"

        # 4. Rejected request followed by a new pending request is allowed
        rej = AccessRequest(
            email="retry.user@example.com",
            status="rejected",
            rejection_reason="Not in pilot cohort",
        )
        db.add(rej)
        db.commit()

        retry = AccessRequest(email="retry.user@example.com", status="pending")
        db.add(retry)
        db.commit()

        rows = db.scalars(
            select(AccessRequest).where(AccessRequest.email == "retry.user@example.com")
        ).all()
        assert len(rows) == 2
        assert {r.status for r in rows} == {"rejected", "pending"}

        # 5. Invalid status rejected by ORM validator and DB CHECK constraint
        with pytest.raises(ValueError):
            AccessRequest(email="bad@example.com", status="unknown")

        with pytest.raises(IntegrityError):
            db.execute(
                text(
                    "INSERT INTO access_requests (id, email, status) "
                    "VALUES (:id, 'bad2@example.com', 'invalid_status')"
                ),
                {"id": uuid.uuid4()},
            )
            db.flush()
        db.rollback()
