import os
import uuid
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import sessionmaker
from app.core.config import get_settings
from app.db.models import (
    AIUsageRecord,
    ApprovedUser,
    CorrectionHistory,
    SavedResult,
    TransformationHistory,
    User,
    UserPreference,
)
from app.db.session import get_db, set_rls_user_context
from app.main import app
from app.services.auth_service import authenticate_google_user

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://akshay@localhost:5432/akshara_spudatha_test",
)
RLS_TEST_ROLE = "vaakya_rls_test"
RLS_TEST_PASS = "vaakya_rls_test_pw"
PROTECTED_TABLES = (
    "correction_histories",
    "transformation_histories",
    "saved_results",
    "ai_usage_records",
    "user_preferences",
)


@pytest.fixture(scope="module")
def pg_rls_env():
    owner_engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    with owner_engine.begin() as conn:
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

    with owner_engine.begin() as conn:
        role_exists = conn.scalar(
            text("SELECT 1 FROM pg_roles WHERE rolname = :role"),
            {"role": RLS_TEST_ROLE},
        )
        if not role_exists:
            conn.execute(
                text(
                    f"CREATE ROLE {RLS_TEST_ROLE} LOGIN PASSWORD '{RLS_TEST_PASS}' "
                    "NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS"
                )
            )
        else:
            conn.execute(
                text(
                    f"ALTER ROLE {RLS_TEST_ROLE} WITH LOGIN PASSWORD '{RLS_TEST_PASS}' "
                    "NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS"
                )
            )
        conn.execute(text(f"GRANT USAGE ON SCHEMA public TO {RLS_TEST_ROLE}"))
        conn.execute(
            text(
                "GRANT SELECT, INSERT, UPDATE, DELETE ON "
                "users, user_sessions, user_preferences, correction_histories, "
                "transformation_histories, saved_results, ai_usage_records, "
                "rate_limit_buckets, approved_users, auth_audit_logs, ai_models "
                f"TO {RLS_TEST_ROLE}"
            )
        )

    rls_url = make_url(TEST_DATABASE_URL).set(
        username=RLS_TEST_ROLE,
        password=RLS_TEST_PASS,
    )
    rls_engine = create_engine(
        rls_url,
        pool_pre_ping=True,
        pool_size=1,
        max_overflow=0,
    )
    RlsSessionLocal = sessionmaker(
        bind=rls_engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )
    OwnerSessionLocal = sessionmaker(
        bind=owner_engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )

    yield {
        "owner_engine": owner_engine,
        "rls_engine": rls_engine,
        "OwnerSessionLocal": OwnerSessionLocal,
        "RlsSessionLocal": RlsSessionLocal,
        "alembic_cfg": alembic_cfg,
    }

    rls_engine.dispose()
    owner_engine.dispose()


def _seed_user(
    owner_session_factory,
    *,
    email: str,
    role: str = "user",
    is_admin: bool = False,
) -> User:
    with owner_session_factory() as db:
        db.add(ApprovedUser(email=email, is_active=True, is_admin=is_admin))
        u = User(
            email=email,
            full_name=email.split("@", 1)[0],
            auth_provider="google",
            role=role,
            is_active=True,
        )
        db.add(u)
        db.flush()
        db.add(UserPreference(user_id=u.id))
        db.add(
            CorrectionHistory(
                user_id=u.id,
                original_text=f"Private original for {email}",
                grammar_only=f"Private corrected for {email}",
                selected_tones=["natural"],
                tone_results=[],
                model_used="meta/muse-ember-1.1:free",
                is_mock=True,
            )
        )
        db.add(
            TransformationHistory(
                user_id=u.id,
                operation="rephrase",
                original_text=f"Private transform for {email}",
                results=[{"id": "1", "label": "Alt 1", "text": "Alt"}],
                model_used="meta/muse-ember-1.1:free",
                is_mock=True,
            )
        )
        db.add(
            SavedResult(
                user_id=u.id,
                source_type="grammar_only",
                title="Saved",
                original_text=f"Private saved orig {email}",
                result_text=f"Private saved res {email}",
                content_hash=uuid.uuid4().hex + uuid.uuid4().hex,
            )
        )
        db.add(
            AIUsageRecord(
                user_id=u.id,
                operation="grammar_correction",
                model_used="meta/muse-ember-1.1:free",
                is_mock=True,
                total_tokens=10,
            )
        )
        db.commit()
        db.refresh(u)
        return u


def test_rls_migration_upgrade_downgrade_and_flags(pg_rls_env):
    owner_engine = pg_rls_env["owner_engine"]
    alembic_cfg = pg_rls_env["alembic_cfg"]

    def _rls_flags():
        with owner_engine.connect() as conn:
            rows = conn.execute(
                text(
                    "SELECT relname, relrowsecurity, relforcerowsecurity "
                    "FROM pg_class WHERE relname = ANY(:tables) ORDER BY relname"
                ),
                {"tables": list(PROTECTED_TABLES)},
            ).mappings().all()
            return {r["relname"]: (r["relrowsecurity"], r["relforcerowsecurity"]) for r in rows}

    flags_up = _rls_flags()
    assert all(enabled and forced for enabled, forced in flags_up.values())

    original_db_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = TEST_DATABASE_URL
    try:
        get_settings.cache_clear()
        command.downgrade(alembic_cfg, "61269520f2fa")
        flags_down = _rls_flags()
        assert all((not enabled) and (not forced) for enabled, forced in flags_down.values())

        command.upgrade(alembic_cfg, "head")
        flags_reup = _rls_flags()
        assert all(enabled and forced for enabled, forced in flags_reup.values())
    finally:
        if original_db_url is not None:
            os.environ["DATABASE_URL"] = original_db_url
        else:
            os.environ.pop("DATABASE_URL", None)
        get_settings.cache_clear()


def test_rls_enforces_user_isolation_under_restricted_role(pg_rls_env):
    OwnerSessionLocal = pg_rls_env["OwnerSessionLocal"]
    RlsSessionLocal = pg_rls_env["RlsSessionLocal"]

    user_a = _seed_user(OwnerSessionLocal, email="rls.a@example.com")
    user_b = _seed_user(OwnerSessionLocal, email="rls.b@example.com")

    # 1. Missing user context fails closed across all 5 protected tables
    with RlsSessionLocal() as db:
        for model in (
            CorrectionHistory,
            TransformationHistory,
            SavedResult,
            AIUsageRecord,
            UserPreference,
        ):
            assert db.scalars(select(model)).all() == []

        with pytest.raises(ProgrammingError):
            db.add(
                SavedResult(
                    user_id=user_a.id,
                    source_type="grammar_only",
                    title="NoCtx",
                    original_text="o",
                    result_text="r",
                    content_hash="a" * 64,
                )
            )
            db.flush()
        db.rollback()

    # 2. User A sees only User A's rows and cannot INSERT/UPDATE/DELETE User B's rows
    with RlsSessionLocal() as db:
        set_rls_user_context(db, user_a.id)

        assert all(r.user_id == user_a.id for r in db.scalars(select(CorrectionHistory)).all())
        assert all(
            r.user_id == user_a.id for r in db.scalars(select(TransformationHistory)).all()
        )
        assert all(r.user_id == user_a.id for r in db.scalars(select(SavedResult)).all())
        assert all(r.user_id == user_a.id for r in db.scalars(select(AIUsageRecord)).all())
        assert all(r.user_id == user_a.id for r in db.scalars(select(UserPreference)).all())

        # Cannot INSERT record owned by User B
        with pytest.raises(ProgrammingError):
            db.add(
                CorrectionHistory(
                    user_id=user_b.id,
                    original_text="spoof",
                    grammar_only="spoof",
                    selected_tones=[],
                    tone_results=[],
                    model_used="meta/muse-ember-1.1:free",
                    is_mock=True,
                )
            )
            db.flush()
        db.rollback()

        # Cannot UPDATE User B's preference or reassign own preference to User B
        set_rls_user_context(db, user_a.id)
        res_other = db.execute(
            text("UPDATE user_preferences SET compact_view = true WHERE user_id = :uid"),
            {"uid": str(user_b.id)},
        )
        assert res_other.rowcount == 0

        with pytest.raises(ProgrammingError):
            db.execute(
                text("UPDATE user_preferences SET user_id = :new_uid WHERE user_id = :old_uid"),
                {"new_uid": str(user_b.id), "old_uid": str(user_a.id)},
            )
        db.rollback()

        # Cannot DELETE User B's saved result
        set_rls_user_context(db, user_a.id)
        del_other = db.execute(
            text("DELETE FROM saved_results WHERE user_id = :uid"),
            {"uid": str(user_b.id)},
        )
        assert del_other.rowcount == 0
        db.rollback()


def test_rls_admin_cannot_read_other_users_private_data_and_pool_reuse_is_safe(
    pg_rls_env, monkeypatch
):
    OwnerSessionLocal = pg_rls_env["OwnerSessionLocal"]
    RlsSessionLocal = pg_rls_env["RlsSessionLocal"]

    admin_user = _seed_user(
        OwnerSessionLocal, email="rls.admin@example.com", role="admin", is_admin=True
    )
    victim_user = _seed_user(OwnerSessionLocal, email="rls.victim@example.com")

    monkeypatch.setenv("AUTH_SECRET_KEY", "test-secret-key-at-least-32-chars-long")
    get_settings.cache_clear()

    def override_get_db():
        db = RlsSessionLocal()
        try:
            yield db
        finally:
            db.info.pop("rls_user_id", None)
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with RlsSessionLocal() as db:
            _, admin_tok = authenticate_google_user(
                db,
                email=admin_user.email,
                google_sub="sub-rls-admin",
                full_name="RLS Admin",
            )
            _, victim_tok = authenticate_google_user(
                db,
                email=victim_user.email,
                google_sub="sub-rls-victim",
                full_name="RLS Victim",
            )

        # Admin can access admin summary, but history API only shows admin's own records
        with TestClient(app) as client:
            client.cookies.set("akshara_session", admin_tok)
            assert client.get("/api/v1/admin/summary").status_code == 200
            hist = client.get("/api/v1/history").json()
            assert all("rls.victim" not in item["original_text"] for item in hist["items"])

        # Same pooled connection (pool_size=1): Victim commits a correction, then queries history
        with TestClient(app) as client:
            client.cookies.set("akshara_session", victim_tok)
            corr = client.post(
                "/api/v1/correct",
                json={"text": "She go to school.", "tones": ["natural"]},
            )
            assert corr.status_code == 200
            hist = client.get("/api/v1/history").json()
            assert any("She go to school." in item["original_text"] for item in hist["items"])

        # Next request on the same pooled connection without auth cannot see victim rows
        with RlsSessionLocal() as db:
            assert db.scalars(select(CorrectionHistory)).all() == []

        # Public health endpoint and new Google OAuth user creation still work under restricted role
        with OwnerSessionLocal() as db:
            db.add(ApprovedUser(email="rls.newuser@example.com", is_active=True, is_admin=False))
            db.commit()

        with RlsSessionLocal() as db:
            new_user, _ = authenticate_google_user(
                db,
                email="rls.newuser@example.com",
                google_sub="sub-rls-newuser",
                full_name="New User",
            )
            assert new_user.email == "rls.newuser@example.com"

        with TestClient(app) as client:
            assert client.get("/api/v1/health").status_code == 200
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()
