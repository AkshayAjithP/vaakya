import json
import httpx
import pytest
from fastapi.testclient import TestClient
from app.core.config import Settings
from app.main import app

pytestmark = pytest.mark.usefixtures("mock_authenticated_ai_user")
from app.prompts.email import build_email_prompt
from app.providers import MockCorrectionProvider, OpenRouterProvider
from app.schemas.email import EmailTone
from app.services.email_service import EmailService, get_email_service

client = TestClient(app)


def _ai_settings(**overrides) -> Settings:
    defaults = {
        "use_mock_ai": False,
        "openrouter_api_key": "sk-or-test-key",
        "openrouter_base_url": "https://openrouter.ai/api/v1",
        "openrouter_model": "openai/gpt-4o-mini",
        "openrouter_timeout": 10.0,
        "openrouter_max_retries": 0,
    }
    defaults.update(overrides)
    return Settings(**defaults)


def _mock_email_override():
    return EmailService(provider=MockCorrectionProvider())


@pytest.mark.parametrize("tone", [t.value for t in EmailTone])
def test_mock_email_generation_all_tones(tone: str):
    app.dependency_overrides[get_email_service] = _mock_email_override
    try:
        res = client.post(
            "/api/v1/email/generate",
            json={
                "topic": "Requesting leave for two days",
                "key_points": "- Not feeling well\n- Need rest\n- Request leave tomorrow and Friday",
                "tone": tone,
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["tone"] == tone
        assert data["is_mock"] is True
        assert data["subject"]
        assert data["body"]
        assert "tomorrow and Friday" in data["body"]
    finally:
        app.dependency_overrides.clear()


def test_email_validation_errors():
    for bad_payload in (
        {"topic": "", "key_points": "Need leave"},
        {"topic": "   ", "key_points": "Need leave"},
        {"topic": "Leave", "key_points": "   \n "},
        {"topic": "Leave", "key_points": "Need leave", "tone": "sarcastic"},
        {"topic": "a" * 301, "key_points": "Need leave"},
        {"topic": "Leave", "key_points": "a" * 3001},
    ):
        res = client.post("/api/v1/email/generate", json=bad_payload)
        assert res.status_code == 422


def test_email_prompt_includes_meaning_and_fact_rules():
    prompt = build_email_prompt(
        "Requesting leave for two days",
        "- Not feeling well\n- Request leave tomorrow and Friday",
        EmailTone.POLITE,
    )
    assert "Do NOT invent dates, names, commitments, facts, or promises" in prompt.system
    assert "Meaning Preservation Rules" in prompt.system
    assert "Requesting leave for two days" in prompt.user
    assert "tomorrow and Friday" in prompt.user


def test_openrouter_email_generation_single_request():
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        body = json.loads(request.content.decode("utf-8"))
        assert body["response_format"]["type"] == "json_schema"
        return httpx.Response(
            200,
            json={
                "id": "gen-email-1",
                "model": "openai/gpt-4o-mini",
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "subject": "Leave Request for Tomorrow and Friday",
                                    "body": "Hi [Recipient Name],\n\nI am not feeling well and need to rest. Could I please take leave tomorrow and Friday? I will complete any pending work upon my return.\n\nBest regards,\n[Your Name]",
                                }
                            )
                        }
                    }
                ],
                "usage": {"prompt_tokens": 100, "completion_tokens": 60, "total_tokens": 160},
            },
        )

    app.dependency_overrides[get_email_service] = lambda: EmailService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        )
    )
    try:
        res = client.post(
            "/api/v1/email/generate",
            json={
                "topic": "Requesting leave for two days",
                "key_points": "Not feeling well, need rest, tomorrow and Friday",
                "tone": "professional",
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert calls == 1
        assert data["is_mock"] is False
        assert data["model_used"] == "openai/gpt-4o-mini"
        assert data["subject"] == "Leave Request for Tomorrow and Friday"
        assert "Best regards" in data["body"]
        assert data["usage"]["total_tokens"] == 160
    finally:
        app.dependency_overrides.clear()


def test_openrouter_missing_fields_and_error_handling():
    def missing_subject(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"content": json.dumps({"subject": "   ", "body": "Hello"})}}
                ]
            },
        )

    app.dependency_overrides[get_email_service] = lambda: EmailService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(missing_subject)),
        )
    )
    try:
        res = client.post(
            "/api/v1/email/generate",
            json={"topic": "Leave", "key_points": "Tomorrow off"},
        )
        assert res.status_code == 502
    finally:
        app.dependency_overrides.pop(get_email_service, None)

    def rate_limited(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": {"message": "Rate limit"}})

    app.dependency_overrides[get_email_service] = lambda: EmailService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(rate_limited)),
        )
    )
    try:
        res = client.post(
            "/api/v1/email/generate",
            json={"topic": "Leave", "key_points": "Tomorrow off"},
        )
        assert res.status_code == 429
    finally:
        app.dependency_overrides.clear()
