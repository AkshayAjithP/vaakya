import json
from unittest.mock import MagicMock
import httpx
import pytest
from fastapi import HTTPException, status
from fastapi.testclient import TestClient
from app.api.routes.tone_analysis import router as tone_analysis_router
from app.core.config import Settings
from app.db.models import AIUsageRecord
from app.db.session import get_db
from app.main import app
from app.providers import MockCorrectionProvider, OpenRouterProvider, ProviderExecutionError
from app.services.rate_limit_service import rate_limit_ai
from app.services.tone_analysis_service import (
    ToneAnalysisService,
    get_tone_analysis_service,
)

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


def _valid_openrouter_json() -> dict:
    return {
        "summary": "The message is polite, clear, and appreciative.",
        "primary_tone": {"tone": "professional", "confidence": "high"},
        "secondary_tones": [{"tone": "friendly", "confidence": "medium"}],
        "emotional_signals": [
            {
                "emotion": "happiness",
                "intensity": "subtle",
                "confidence": "medium",
                "evidence": "Thank you for your quick help!",
            }
        ],
        "communication_quality": {
            "politeness": {"level": "high", "note": "Appreciative phrasing."},
            "professionalism": {"level": "high", "note": "Appropriate for workplace use."},
            "assertiveness": {"level": "balanced", "note": "Respectful and clear."},
            "clarity": {"level": "clear", "note": "Easy to understand."},
            "conciseness": {"level": "concise", "note": "No filler."},
        },
        "recipient_perception": {
            "likely_interpretation": "Recipient will feel appreciated and clear on next steps.",
            "potential_risks": [],
            "context_sufficiency": "sufficient",
            "uncertainty_note": None,
        },
        "evidence_phrases": [
            {
                "phrase": "Thank you for your quick help!",
                "signal": "warmth / professionalism",
                "explanation": "Expresses gratitude clearly.",
            }
        ],
        "improvement_suggestions": ["No changes needed."],
        "suggested_alternative": None,
    }


# ---------------------------------------------------------------------------
# 1. Authentication & Rate Limiting
# ---------------------------------------------------------------------------


def test_unauthenticated_analyze_tone_returns_401():
    app.dependency_overrides.clear()
    app.dependency_overrides[get_db] = lambda: MagicMock()
    try:
        res = client.post(
            "/api/v1/analyze-tone",
            json={"text": "Thank you for sending the update."},
        )
        assert res.status_code == 401
    finally:
        app.dependency_overrides.clear()


def test_analyze_tone_route_has_rate_limit_dependency():
    route = next(r for r in tone_analysis_router.routes if getattr(r, "path", "") == "/analyze-tone")
    dep_calls = [dep.dependency for dep in route.dependencies]
    assert rate_limit_ai in dep_calls


def test_analyze_tone_rate_limit_429_propagates(mock_authenticated_ai_user):
    def _reject_rate_limit():
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded.",
        )

    app.dependency_overrides[rate_limit_ai] = _reject_rate_limit
    try:
        res = client.post(
            "/api/v1/analyze-tone",
            json={"text": "Please review this update."},
        )
        assert res.status_code == 429
    finally:
        app.dependency_overrides.pop(rate_limit_ai, None)


# ---------------------------------------------------------------------------
# 2. Request Validation
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "payload",
    [
        {"text": ""},
        {"text": "   \n\t  "},
        {"text": "a" * 5001},
        {"text": "Valid message.", "context": "c" * 301},
    ],
)
def test_invalid_inputs_return_422(mock_authenticated_ai_user, payload: dict):
    res = client.post("/api/v1/analyze-tone", json=payload)
    assert res.status_code == 422


def test_authenticated_mock_analyze_tone_succeeds(mock_authenticated_ai_user):
    fake_user, mock_db = mock_authenticated_ai_user
    app.dependency_overrides[get_tone_analysis_service] = lambda: ToneAnalysisService(
        provider=MockCorrectionProvider()
    )
    try:
        res = client.post(
            "/api/v1/analyze-tone",
            json={
                "text": "  Thank you for your help! Looking forward to working together.  ",
                "context": "Email to colleague",
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["original_text"] == "Thank you for your help! Looking forward to working together."
        assert data["primary_tone"]["tone"] == "professional"
        assert data["is_mock"] is True
        assert data["model_used"] == "mock"

        assert mock_db.add.called
        added_obj = mock_db.add.call_args[0][0]
        assert isinstance(added_obj, AIUsageRecord)
        assert added_obj.operation == "tone_analysis"
        assert added_obj.user_id == fake_user.id
        assert added_obj.model_used == "mock"
        assert added_obj.is_mock is True
        assert mock_db.commit.called
    finally:
        app.dependency_overrides.pop(get_tone_analysis_service, None)


# ---------------------------------------------------------------------------
# 3. OpenRouter Integration, Error Mapping & Usage Recording
# ---------------------------------------------------------------------------


def test_openrouter_analyze_tone_records_usage_and_tokens(mock_authenticated_ai_user):
    fake_user, mock_db = mock_authenticated_ai_user
    mock_response = {
        "model": "openai/gpt-4o-mini",
        "choices": [{"message": {"content": json.dumps(_valid_openrouter_json())}}],
        "usage": {
            "prompt_tokens": 140,
            "completion_tokens": 210,
            "total_tokens": 350,
            "cost": 0.00051,
        },
    }
    transport = httpx.MockTransport(lambda _req: httpx.Response(200, json=mock_response))
    async_client = httpx.AsyncClient(transport=transport)
    provider = OpenRouterProvider(settings=_ai_settings(), client=async_client)
    app.dependency_overrides[get_tone_analysis_service] = lambda: ToneAnalysisService(
        provider=provider
    )
    try:
        res = client.post(
            "/api/v1/analyze-tone",
            json={"text": "Thank you for your quick help!"},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["is_mock"] is False
        assert data["model_used"] == "openai/gpt-4o-mini"
        assert data["usage"]["total_tokens"] == 350

        added_obj = mock_db.add.call_args[0][0]
        assert isinstance(added_obj, AIUsageRecord)
        assert added_obj.operation == "tone_analysis"
        assert added_obj.user_id == fake_user.id
        assert added_obj.model_used == "openai/gpt-4o-mini"
        assert added_obj.is_mock is False
        assert added_obj.prompt_tokens == 140
        assert added_obj.completion_tokens == 210
        assert added_obj.total_tokens == 350
        assert added_obj.cost == 0.00051
        assert mock_db.commit.called
    finally:
        app.dependency_overrides.pop(get_tone_analysis_service, None)


def test_openrouter_error_maps_and_does_not_record_usage(mock_authenticated_ai_user):
    _fake_user, mock_db = mock_authenticated_ai_user

    class _FailingProvider(MockCorrectionProvider):
        async def analyze_tone(self, text, context, prompt):
            raise ProviderExecutionError("Upstream timeout", status_code=504)

    app.dependency_overrides[get_tone_analysis_service] = lambda: ToneAnalysisService(
        provider=_FailingProvider()
    )
    try:
        res = client.post(
            "/api/v1/analyze-tone",
            json={"text": "Please review the document."},
        )
        assert res.status_code == 504
        assert "Upstream timeout" in res.json()["detail"]
        assert not mock_db.add.called
        assert not mock_db.commit.called
    finally:
        app.dependency_overrides.pop(get_tone_analysis_service, None)


def test_malformed_ai_response_returns_502_and_does_not_record_usage(
    mock_authenticated_ai_user,
):
    _fake_user, mock_db = mock_authenticated_ai_user
    bad_payload = _valid_openrouter_json()
    bad_payload["primary_tone"]["tone"] = "invalid_tone"

    transport = httpx.MockTransport(
        lambda _req: httpx.Response(
            200,
            json={
                "model": "openai/gpt-4o-mini",
                "choices": [{"message": {"content": json.dumps(bad_payload)}}],
            },
        )
    )
    async_client = httpx.AsyncClient(transport=transport)
    provider = OpenRouterProvider(settings=_ai_settings(), client=async_client)
    app.dependency_overrides[get_tone_analysis_service] = lambda: ToneAnalysisService(
        provider=provider
    )
    try:
        res = client.post(
            "/api/v1/analyze-tone",
            json={"text": "Please review the document."},
        )
        assert res.status_code == 502
        assert not mock_db.add.called
        assert not mock_db.commit.called
    finally:
        app.dependency_overrides.pop(get_tone_analysis_service, None)
