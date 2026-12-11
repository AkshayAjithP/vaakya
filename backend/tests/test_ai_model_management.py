import json
import os
from concurrent.futures import ThreadPoolExecutor
import httpx
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import sessionmaker
from app.core.config import get_settings
from app.db.models import AIModel, AIUsageRecord, ApprovedUser, AuthAuditLog
from app.db.session import get_db
from app.main import app
from app.providers import OpenRouterProvider
from app.schemas.models import AIModelCreateRequest, AIModelUpdateRequest
from app.services.auth_service import authenticate_google_user
from app.services.model_service import ModelRuleError, resolve_effective_model, update_model

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://akshay@localhost:5432/akshara_spudatha_test",
)


@pytest.fixture(scope="module")
def pg_model_mgmt_factory():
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
        db.add(ApprovedUser(email="model.admin@example.com", is_active=True, is_admin=True))
        db.add(ApprovedUser(email="user.a@example.com", is_active=True, is_admin=False))
        db.add(ApprovedUser(email="user.b@example.com", is_active=True, is_admin=False))
        db.commit()
    yield SessionLocal
    engine.dispose()


@pytest.fixture()
def model_mgmt_env(pg_model_mgmt_factory, monkeypatch):
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-secret-key-at-least-32-chars-long")
    get_settings.cache_clear()

    def override_get_db():
        db = pg_model_mgmt_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield pg_model_mgmt_factory
    finally:
        app.dependency_overrides.clear()
        get_settings.cache_clear()


def test_admin_model_authorization_and_crud_lifecycle(model_mgmt_env):
    SessionLocal = model_mgmt_env

    with TestClient(app) as anon:
        assert anon.get("/api/v1/models").status_code == 401
        assert anon.get("/api/v1/admin/models").status_code == 401
        assert anon.post("/api/v1/admin/models", json={}).status_code == 401

    with SessionLocal() as db:
        _, user_a_tok = authenticate_google_user(
            db, email="user.a@example.com", google_sub="sub-user-a", full_name="User A"
        )
        admin_user, admin_tok = authenticate_google_user(
            db, email="model.admin@example.com", google_sub="sub-m-admin", full_name="Admin"
        )

    with TestClient(app) as user_client:
        user_client.cookies.set("akshara_session", user_a_tok)
        assert user_client.get("/api/v1/admin/models").status_code == 403
        assert (
            user_client.post(
                "/api/v1/admin/models",
                json={"model_id": "openai/gpt-4o-mini", "display_name": "GPT-4o Mini", "provider": "OpenAI"},
            ).status_code
            == 403
        )

    with TestClient(app) as admin_client:
        admin_client.cookies.set("akshara_session", admin_tok)

        # List seeded model
        res_list = admin_client.get("/api/v1/admin/models")
        assert res_list.status_code == 200
        assert res_list.json()["total"] == 1
        seeded_id = res_list.json()["items"][0]["id"]

        # Cannot disable or delete the last enabled / default model
        assert admin_client.patch(f"/api/v1/admin/models/{seeded_id}", json={"is_enabled": False}).status_code == 400
        assert admin_client.delete(f"/api/v1/admin/models/{seeded_id}").status_code == 400

        # Invalid model_id rejected with 422
        assert (
            admin_client.post(
                "/api/v1/admin/models",
                json={"model_id": "invalid slug", "display_name": "Bad", "provider": "X"},
            ).status_code
            == 422
        )

        # Add two new models
        add_a = admin_client.post(
            "/api/v1/admin/models",
            json={
                "model_id": "openai/gpt-4o-mini",
                "display_name": "GPT-4o Mini",
                "provider": "OpenAI",
                "description": "Fast OpenAI model",
                "sort_order": 1,
            },
        )
        assert add_a.status_code == 201
        model_a_uuid = add_a.json()["id"]

        # Duplicate rejected with 409
        assert (
            admin_client.post(
                "/api/v1/admin/models",
                json={"model_id": "openai/gpt-4o-mini", "display_name": "Dup", "provider": "OpenAI"},
            ).status_code
            == 409
        )

        add_b = admin_client.post(
            "/api/v1/admin/models",
            json={
                "model_id": "anthropic/claude-3.5-haiku",
                "display_name": "Claude 3.5 Haiku",
                "provider": "Anthropic",
                "is_enabled": False,
                "sort_order": 2,
            },
        )
        assert add_b.status_code == 201
        model_b_uuid = add_b.json()["id"]

        # User /models endpoint shows ONLY enabled models
        with TestClient(app) as user_client:
            user_client.cookies.set("akshara_session", user_a_tok)
            user_models = user_client.get("/api/v1/models")
            assert user_models.status_code == 200
            ids = [m["model_id"] for m in user_models.json()["items"]]
            assert "openai/gpt-4o-mini" in ids
            assert "anthropic/claude-3.5-haiku" not in ids

            # Selecting disabled or unknown model fails with 422
            assert (
                user_client.put(
                    "/api/v1/preferences",
                    json={
                        "preferred_tones": ["natural"],
                        "default_mode": "grammar",
                        "preferred_model": "anthropic/claude-3.5-haiku",
                        "auto_explain": False,
                        "compact_view": False,
                    },
                ).status_code
                == 422
            )

            # Selecting enabled model succeeds
            pref_ok = user_client.put(
                "/api/v1/preferences",
                json={
                    "preferred_tones": ["natural"],
                    "default_mode": "grammar",
                    "preferred_model": "openai/gpt-4o-mini",
                    "auto_explain": False,
                    "compact_view": False,
                },
            )
            assert pref_ok.status_code == 200
            assert pref_ok.json()["preferred_model"] == "openai/gpt-4o-mini"

        # Enable B, edit metadata, set default to A, then delete B
        assert admin_client.patch(f"/api/v1/admin/models/{model_b_uuid}", json={"is_enabled": True, "display_name": "Claude Haiku 3.5"}).status_code == 200
        assert admin_client.patch(f"/api/v1/admin/models/{model_a_uuid}", json={"is_default": True}).status_code == 200
        assert admin_client.delete(f"/api/v1/admin/models/{model_b_uuid}").status_code == 204

        # Reset default back to seeded model so other tests have clean state
        assert admin_client.patch(f"/api/v1/admin/models/{seeded_id}", json={"is_default": True}).status_code == 200

        with SessionLocal() as db:
            events = set(
                db.scalars(
                    select(AuthAuditLog.event_type).where(AuthAuditLog.email == admin_user.email)
                ).all()
            )
            for expected_ev in (
                "admin_model_add",
                "admin_model_enable",
                "admin_model_default",
                "admin_model_remove",
            ):
                assert expected_ev in events


def test_dynamic_openrouter_model_across_all_six_ai_features(model_mgmt_env, monkeypatch):
    SessionLocal = model_mgmt_env
    monkeypatch.setenv("USE_MOCK_AI", "false")
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-test-key")
    monkeypatch.setenv("OPENROUTER_MODEL", "meta/muse-ember-1.1:free")
    get_settings.cache_clear()

    sent_models: list[str] = []

    def mock_openrouter_transport(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        model_sent = body["model"]
        sent_models.append(model_sent)
        schema_name = body["response_format"]["json_schema"]["name"]

        if "correction" in schema_name or "batch" in schema_name:
            content = {"grammar_only": "She goes home.", "tone_results": []}
        elif "rephrase" in schema_name or "transform" in schema_name:
            content = {"results": [{"id": "1", "text": "Alt 1"}, {"id": "2", "text": "Alt 2"}, {"id": "3", "text": "Alt 3"}]}
        elif "explanation" in schema_name:
            content = {"explanations": []}
        elif "email" in schema_name:
            content = {"subject": "Test Subject", "body": "Test email body."}
        elif "smart_reply" in schema_name:
            content = {"reply": "Test reply.", "needs_clarification": False, "clarification_note": None}
        else:
            content = {"detected_source_language": "English", "translated_text": "Translated."}

        return httpx.Response(
            200,
            json={
                "id": "gen-dyn-1",
                "model": model_sent,
                "choices": [{"message": {"content": json.dumps(content)}}],
                "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
            },
        )

    # Patch httpx.AsyncClient inside OpenRouterProvider to use MockTransport
    real_async_client = httpx.AsyncClient
    monkeypatch.setattr(
        "app.providers.openrouter_provider.httpx.AsyncClient",
        lambda **kwargs: real_async_client(transport=httpx.MockTransport(mock_openrouter_transport)),
    )

    with SessionLocal() as db:
        admin_user, _ = authenticate_google_user(
            db, email="model.admin@example.com", google_sub="sub-m-admin", full_name="Admin"
        )
        # Ensure second model exists and is enabled
        existing_b = db.scalar(select(AIModel).where(AIModel.model_id == "anthropic/claude-3.5-haiku"))
        if existing_b is None:
            from app.services.model_service import add_model

            add_model(
                db,
                AIModelCreateRequest(
                    model_id="anthropic/claude-3.5-haiku",
                    display_name="Claude Haiku",
                    provider="Anthropic",
                ),
                admin_user=admin_user,
            )

        user_a, tok_a = authenticate_google_user(
            db, email="user.a@example.com", google_sub="sub-user-a", full_name="User A"
        )
        user_b, tok_b = authenticate_google_user(
            db, email="user.b@example.com", google_sub="sub-user-b", full_name="User B"
        )

    with TestClient(app) as client_a, TestClient(app) as client_b:
        client_a.cookies.set("akshara_session", tok_a)
        client_b.cookies.set("akshara_session", tok_b)

        client_a.put(
            "/api/v1/preferences",
            json={"preferred_tones": ["natural"], "default_mode": "grammar", "preferred_model": "openai/gpt-4o-mini", "auto_explain": False, "compact_view": False},
        )
        client_b.put(
            "/api/v1/preferences",
            json={"preferred_tones": ["natural"], "default_mode": "grammar", "preferred_model": "anthropic/claude-3.5-haiku", "auto_explain": False, "compact_view": False},
        )

        # Call all 6 AI endpoints as User A -> all must send openai/gpt-4o-mini
        sent_models.clear()
        assert client_a.post("/api/v1/correct", json={"text": "She go home.", "tones": []}).status_code == 200
        assert client_a.post("/api/v1/transform", json={"text": "Hello world.", "operation": "rephrase"}).status_code == 200
        assert client_a.post("/api/v1/explain", json={"original_text": "She go.", "corrected_text": "She goes."}).status_code == 200
        assert client_a.post("/api/v1/email/generate", json={"topic": "Update", "key_points": "All done", "tone": "professional"}).status_code == 200
        assert client_a.post("/api/v1/smart-reply", json={"incoming_message": "Status?", "intended_reply": "Done", "tone": "professional"}).status_code == 200
        assert client_a.post("/api/v1/translate", json={"text": "Hello", "target_language": "hindi"}).status_code == 200

        assert sent_models == ["openai/gpt-4o-mini"] * 6

        # Call as User B -> must send anthropic/claude-3.5-haiku
        sent_models.clear()
        res_b = client_b.post("/api/v1/smart-reply", json={"incoming_message": "Status?", "intended_reply": "Done", "tone": "professional"})
        assert res_b.status_code == 200
        assert sent_models == ["anthropic/claude-3.5-haiku"]

        # Disable User B's preferred model -> next request falls back to system default
        with SessionLocal() as db:
            model_b = db.scalar(select(AIModel).where(AIModel.model_id == "anthropic/claude-3.5-haiku"))
            assert model_b is not None
            update_model(db, model_b.id, AIModelUpdateRequest(is_enabled=False), admin_user=admin_user)

        sent_models.clear()
        res_b_fallback = client_b.post("/api/v1/correct", json={"text": "He go.", "tones": []})
        assert res_b_fallback.status_code == 200
        assert sent_models == ["meta/muse-ember-1.1:free"]


def test_concurrent_default_updates_never_produce_multiple_defaults(model_mgmt_env):
    SessionLocal = model_mgmt_env
    with SessionLocal() as db:
        admin_user, _ = authenticate_google_user(
            db, email="model.admin@example.com", google_sub="sub-m-admin", full_name="Admin"
        )
        m_a = db.scalar(select(AIModel).where(AIModel.model_id == "openai/gpt-4o-mini"))
        m_seed = db.scalar(select(AIModel).where(AIModel.model_id == "meta/muse-ember-1.1:free"))
        assert m_a is not None and m_seed is not None
        ids = [m_a.id, m_seed.id, m_a.id, m_seed.id]

    def _switch_default(target_id):
        with SessionLocal() as db:
            update_model(db, target_id, AIModelUpdateRequest(is_default=True), admin_user=admin_user)

    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(_switch_default, ids))

    with SessionLocal() as db:
        defaults = db.scalars(select(AIModel).where(AIModel.is_default.is_(True))).all()
        assert len(defaults) == 1
