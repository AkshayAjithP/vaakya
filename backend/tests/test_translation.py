import json
import httpx
import pytest
from fastapi.testclient import TestClient
from app.core.config import Settings
from app.main import app

pytestmark = pytest.mark.usefixtures("mock_authenticated_ai_user")
from app.prompts.translation import build_translation_prompt
from app.providers import MockCorrectionProvider, OpenRouterProvider
from app.schemas.translation import TargetLanguage
from app.services.translation_service import (
    TranslationService,
    get_translation_service,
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


def _mock_translation_override():
    return TranslationService(provider=MockCorrectionProvider())


@pytest.mark.parametrize("target", [t.value for t in TargetLanguage])
def test_mock_translation_all_five_targets(target: str):
    app.dependency_overrides[get_translation_service] = _mock_translation_override
    try:
        res = client.post(
            "/api/v1/translate",
            json={
                "text": "I am not feeling well today and will not come to the office.",
                "target_language": target,
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["target_language"] == target
        assert data["detected_source_language"] == "English"
        assert data["translated_text"]
        assert data["is_mock"] is True
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    ("malayalam_text", "expected_manglish"),
    [
        (
            "ഞാൻ ഇന്ന് ഓഫീസിൽ വരില്ല. എനിക്ക് സുഖമില്ല.",
            "Njan innu office-il varilla. Enikku sukhamilla.",
        ),
        (
            "നിങ്ങൾ എപ്പോൾ വരും?",
            "Ningal eppol varum?",
        ),
        (
            "എനിക്ക് ഈ ജോലി പൂർത്തിയാക്കണം.",
            "Enikku ee joli poorthiyakkanam.",
        ),
    ],
)
def test_manglish_malayalam_examples(malayalam_text: str, expected_manglish: str):
    app.dependency_overrides[get_translation_service] = _mock_translation_override
    try:
        res = client.post(
            "/api/v1/translate",
            json={"text": malayalam_text, "target_language": "manglish"},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["detected_source_language"] == "Malayalam"
        assert data["translated_text"] == expected_manglish
        assert not any("\u0d00" <= ch <= "\u0d7f" for ch in data["translated_text"])
    finally:
        app.dependency_overrides.clear()


def test_manglish_prompt_enforces_transliteration_not_english():
    prompt = build_translation_prompt("നിങ്ങൾ എപ്പോൾ വരും?", TargetLanguage.MANGLISH)
    assert "Do NOT translate Malayalam into English" in prompt.system
    assert "Do NOT output Malayalam Unicode script" in prompt.system
    assert "Njan innu office-il varilla. Enikku sukhamilla." in prompt.system


def test_translation_validation_and_bounds():
    for bad in (
        {"text": "", "target_language": "english"},
        {"text": "   \n ", "target_language": "hindi"},
        {"text": "Hello", "target_language": "french"},
        {"text": "a" * 5001, "target_language": "marathi"},
    ):
        res = client.post("/api/v1/translate", json=bad)
        assert res.status_code == 422


def test_openrouter_translation_single_request_and_manglish_script_guard():
    calls = 0

    def ok_handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        body = json.loads(request.content.decode("utf-8"))
        assert body["response_format"]["type"] == "json_schema"
        return httpx.Response(
            200,
            json={
                "id": "gen-trans-1",
                "model": "openai/gpt-4o-mini",
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "detected_source_language": "Malayalam",
                                    "translated_text": "Ningal eppol varum?",
                                }
                            )
                        }
                    }
                ],
                "usage": {"prompt_tokens": 75, "completion_tokens": 20, "total_tokens": 95},
            },
        )

    app.dependency_overrides[get_translation_service] = lambda: TranslationService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(ok_handler)),
        )
    )
    try:
        res = client.post(
            "/api/v1/translate",
            json={"text": "നിങ്ങൾ എപ്പോൾ വരും?", "target_language": "manglish"},
        )
        assert res.status_code == 200
        data = res.json()
        assert calls == 1
        assert data["is_mock"] is False
        assert data["detected_source_language"] == "Malayalam"
        assert data["translated_text"] == "Ningal eppol varum?"
        assert data["usage"]["total_tokens"] == 95
    finally:
        app.dependency_overrides.pop(get_translation_service, None)

    # Reject Malayalam Unicode script if provider mistakenly returns it for manglish
    def bad_script_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "detected_source_language": "Malayalam",
                                    "translated_text": "നിങ്ങൾ എപ്പോൾ വരും?",
                                }
                            )
                        }
                    }
                ]
            },
        )

    app.dependency_overrides[get_translation_service] = lambda: TranslationService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(bad_script_handler)),
        )
    )
    try:
        res_bad = client.post(
            "/api/v1/translate",
            json={"text": "When will you come?", "target_language": "manglish"},
        )
        assert res_bad.status_code == 502
        assert "Roman/English characters" in res_bad.json()["detail"]
    finally:
        app.dependency_overrides.pop(get_translation_service, None)

    # Error propagation (429)
    def rate_limit_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": {"message": "Rate limit"}})

    app.dependency_overrides[get_translation_service] = lambda: TranslationService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(rate_limit_handler)),
        )
    )
    try:
        res_429 = client.post(
            "/api/v1/translate",
            json={"text": "Hello", "target_language": "hindi"},
        )
        assert res_429.status_code == 429
    finally:
        app.dependency_overrides.clear()
