from concurrent.futures import ThreadPoolExecutor
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker
from app.core.config import Settings, get_settings
from app.db.models import RateLimitBucket, User, UserSession
from app.db.session import get_db
from app.main import app, create_app
from app.services.rate_limit_service import enforce_rate_limit

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://akshay@localhost:5432/akshara_spudatha_test",
)


@pytest.fixture(scope="module")
def pg_prod_session_factory():
    from alembic import command
    from alembic.config import Config

    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))

    alembic_cfg = Config("alembic.ini")
    original = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = TEST_DATABASE_URL
    try:
        get_settings.cache_clear()
        command.upgrade(alembic_cfg, "head")
    finally:
        if original is not None:
            os.environ["DATABASE_URL"] = original
        else:
            os.environ.pop("DATABASE_URL", None)
        get_settings.cache_clear()

    SessionLocal = sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )
    from app.db.models import ApprovedUser, User

    with SessionLocal() as db:
        db.add(ApprovedUser(email="pager@example.com", is_active=True, is_admin=False))
        db.add(ApprovedUser(email="prodtester@example.com", is_active=True, is_admin=False))
        db.add(
            User(
                email="prodtester@example.com",
                full_name="Prod Tester",
                is_active=True,
            )
        )
        db.commit()
    yield SessionLocal
    engine.dispose()


def test_production_config_validation():
    # Weak secret rejected
    with pytest.raises(ValueError, match="AUTH_SECRET_KEY"):
        Settings(
            environment="production",
            auth_secret_key="short",
            auth_cookie_secure=True,
            database_url="postgresql+psycopg://user:pass@ep-neon.aws.neon.tech/db?sslmode=require",
            use_mock_ai=True,
        ).validate_production_config()

    # Insecure cookie rejected
    with pytest.raises(ValueError, match="AUTH_COOKIE_SECURE"):
        Settings(
            environment="production",
            auth_secret_key="a" * 40,
            auth_cookie_secure=False,
            database_url="postgresql+psycopg://user:pass@ep-neon.aws.neon.tech/db?sslmode=require",
            use_mock_ai=True,
        ).validate_production_config()

    # Localhost DB rejected
    with pytest.raises(ValueError, match="DATABASE_URL"):
        Settings(
            environment="production",
            auth_secret_key="a" * 40,
            auth_cookie_secure=True,
            database_url="postgresql+psycopg://user:pass@localhost:5432/db",
            use_mock_ai=True,
        ).validate_production_config()

    # Valid production config passes
    Settings(
        environment="production",
        auth_secret_key="x" * 48,
        auth_cookie_secure=True,
        database_url="postgresql+psycopg://user:pass@ep-neon.aws.neon.tech/db?sslmode=require",
        use_mock_ai=False,
        openrouter_api_key="sk-or-prod-key",
        openrouter_model="openai/gpt-4o-mini",
    ).validate_production_config()


def test_csrf_rejects_untrusted_origin():
    with TestClient(app) as client:
        res = client.post(
            "/api/v1/correct",
            headers={"Origin": "https://evil.example.com"},
            json={"text": "Hello world.", "tones": []},
        )
        assert res.status_code == 403
        assert "Untrusted request origin" in res.json()["detail"]


def test_shared_postgres_rate_limiting(pg_prod_session_factory, monkeypatch):
    from app.api.dependencies import get_current_user
    from app.db.models import User

    def override_get_db():
        db = pg_prod_session_factory()
        try:
            yield db
        finally:
            db.close()

    with pg_prod_session_factory() as db:
        real_user = db.query(User).filter(User.email == "prodtester@example.com").one()
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("RATE_LIMIT_AI_PER_MINUTE", "2")
    get_settings.cache_clear()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = lambda: real_user
    try:
        with TestClient(app) as client:
            r1 = client.post("/api/v1/correct", json={"text": "One.", "tones": []})
            r2 = client.post("/api/v1/correct", json={"text": "Two.", "tones": []})
            r3 = client.post("/api/v1/correct", json={"text": "Three.", "tones": []})
            assert r1.status_code == 200
            assert r2.status_code == 200
            assert r3.status_code == 429
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_sql_history_pagination_and_session_cleanup(pg_prod_session_factory, monkeypatch):
    def override_get_db():
        db = pg_prod_session_factory()
        try:
            yield db
        finally:
            db.close()

    monkeypatch.setenv("SCHEDULER_SECRET", "super-secret-scheduler-token")
    monkeypatch.setenv("ALLOW_PASSWORD_AUTH", "true")
    get_settings.cache_clear()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            reg = client.post(
                "/api/v1/auth/register",
                json={
                    "email": "pager@example.com",
                    "full_name": "Pager User",
                    "password": "Password123",
                },
            )
            assert reg.status_code == 201

            for idx in range(3):
                assert (
                    client.post(
                        "/api/v1/correct",
                        json={"text": f"Sentence number {idx}.", "tones": ["natural"]},
                    ).status_code
                    == 200
                )

            assert (
                client.post(
                    "/api/v1/transform",
                    json={"text": "Shorten this sentence please.", "operation": "shorten"},
                ).status_code
                == 200
            )

            page1 = client.get("/api/v1/history?limit=2&offset=0&sort=newest")
            page2 = client.get("/api/v1/history?limit=2&offset=2&sort=newest")
            assert page1.status_code == 200
            assert page1.json()["total"] == 4
            assert len(page1.json()["items"]) == 2
            assert len(page2.json()["items"]) == 2
            assert page1.json()["items"][0]["id"] != page2.json()["items"][0]["id"]

            # Seed expired session + expired rate-limit bucket and test cleanup endpoint
            with pg_prod_session_factory() as db:
                user = db.query(User).filter(User.email == "pager@example.com").one()
                past = datetime.now(timezone.utc) - timedelta(hours=2)
                db.add(
                    UserSession(
                        user_id=user.id,
                        token_hash="expired-hash-test",
                        expires_at=past,
                    )
                )
                db.add(
                    RateLimitBucket(
                        bucket_key="expired:test:1",
                        count=5,
                        expires_at=past,
                    )
                )
                db.commit()

            # Wrong secret rejected
            bad_cleanup = client.post(
                "/api/v1/internal/cleanup-sessions",
                headers={"X-Scheduler-Secret": "wrong"},
            )
            assert bad_cleanup.status_code == 403

            # Valid secret purges expired records
            ok_cleanup = client.post(
                "/api/v1/internal/cleanup-sessions",
                headers={"X-Scheduler-Secret": "super-secret-scheduler-token"},
            )
            assert ok_cleanup.status_code == 200
            assert ok_cleanup.json()["sessions_deleted"] >= 1
            assert ok_cleanup.json()["rate_limit_buckets_deleted"] >= 1
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_rate_limit_concurrent_atomicity_and_xff_spoof_protection(
    pg_prod_session_factory, monkeypatch
):
    from app.api.dependencies import get_current_user
    from app.db.models import User

    def override_get_db():
        db = pg_prod_session_factory()
        try:
            yield db
        finally:
            db.close()

    with pg_prod_session_factory() as db:
        real_user = db.query(User).filter(User.email == "prodtester@example.com").one()
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("RATE_LIMIT_AI_PER_MINUTE", "5")
    get_settings.cache_clear()
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = lambda: real_user

    try:
        with TestClient(app) as client:
            # 10 concurrent requests with spoofed leftmost X-Forwarded-For IPs but same rightmost IP
            def send_req(idx: int) -> int:
                res = client.post(
                    "/api/v1/correct",
                    headers={"X-Forwarded-For": f"10.0.0.{idx}, 198.51.100.42"},
                    json={"text": f"Concurrent {idx}.", "tones": []},
                )
                return res.status_code

            with ThreadPoolExecutor(max_workers=10) as pool:
                statuses = list(pool.map(send_req, range(10)))

            assert statuses.count(200) == 5
            assert statuses.count(429) == 5
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_rate_limit_fails_open_on_db_error(monkeypatch):
    class BrokenDB:
        def execute(self, *_args, **_kwargs):
            raise OperationalError("stmt", {}, Exception("connection lost"))

        def rollback(self):
            pass

    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    get_settings.cache_clear()
    try:
        # Must not raise 500
        enforce_rate_limit(
            db=BrokenDB(),  # type: ignore[arg-type]
            scope="ai",
            identifier="ip:1.2.3.4",
            limit_per_minute=5,
        )
    finally:
        get_settings.cache_clear()


def test_csrf_same_origin_and_production_missing_origin_with_cookie(
    pg_prod_session_factory, monkeypatch
):
    from app.api.dependencies import get_current_user
    from app.db.models import User

    def override_get_db():
        db = pg_prod_session_factory()
        try:
            yield db
        finally:
            db.close()

    with pg_prod_session_factory() as db:
        real_user = db.query(User).filter(User.email == "prodtester@example.com").one()
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("AUTH_SECRET_KEY", "p" * 40)
    monkeypatch.setenv("AUTH_COOKIE_SECURE", "true")
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://akshay@127.0.0.1:5432/akshara_spudatha_test")
    monkeypatch.setenv("USE_MOCK_AI", "true")
    get_settings.cache_clear()
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = lambda: real_user

    try:
        with TestClient(app) as client:
            client.cookies.set("akshara_session", "dummy-cookie")
            # Missing Origin+Referer WITH session cookie in production -> 403
            res_missing = client.post(
                "/api/v1/correct",
                json={"text": "Hello.", "tones": []},
            )
            assert res_missing.status_code == 403
            assert "Missing Origin or Referer" in res_missing.json()["detail"]

            # Allowed same-origin request -> 200
            res_same = client.post(
                "/api/v1/correct",
                headers={"Host": "akshara.run.app", "Origin": "https://akshara.run.app"},
                json={"text": "Hello.", "tones": []},
            )
            assert res_same.status_code == 200
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_spa_static_serving_and_api_isolation(monkeypatch):
    dist_dir = Path(__file__).resolve().parents[2] / "frontend" / "dist"
    if not (dist_dir / "index.html").is_file():
        pytest.skip("frontend/dist not built")

    monkeypatch.setenv("FRONTEND_DIST_DIR", str(dist_dir))
    get_settings.cache_clear()
    try:
        spa_app = create_app()
        with TestClient(spa_app) as client:
            assert client.get("/").status_code == 200
            assert "text/html" in client.get("/history").headers["content-type"]
            assert "text/html" in client.get("/saved").headers["content-type"]
            assert "text/html" in client.get("/preferences").headers["content-type"]
            assert client.get("/api/v1/health").json()["status"] == "ok"
            api_404 = client.get("/api/v1/nonexistent")
            assert api_404.status_code == 404
            assert api_404.json()["detail"] == "Not found"
    finally:
        get_settings.cache_clear()
