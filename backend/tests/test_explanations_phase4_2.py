import json
import httpx
import pytest
from fastapi.testclient import TestClient
from app.core.config import Settings
from app.main import app

pytestmark = pytest.mark.usefixtures("mock_authenticated_ai_user")
from app.providers import MockCorrectionProvider, OpenRouterProvider
from app.services.explanation_service import (
    ExplanationService,
    get_explanation_service,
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


def _mock_explain_override():
    return ExplanationService(provider=MockCorrectionProvider())


def test_mock_multiple_corrections_explained():
    app.dependency_overrides[get_explanation_service] = _mock_explain_override
    try:
        res = client.post(
            "/api/v1/explain",
            json={
                "original_text": "I am not feeling good, can I take a leave tomorrow and Friday?",
                "corrected_text": "I'm not feeling well. Can I take leave tomorrow and Friday?",
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["is_mock"] is True
        assert len(data["explanations"]) == 3
        categories = [item["category"] for item in data["explanations"]]
        assert "Word Choice" in categories
        assert "Punctuation" in categories
    finally:
        app.dependency_overrides.clear()


def test_no_corrections_required_returns_empty_list():
    app.dependency_overrides[get_explanation_service] = _mock_explain_override
    try:
        res = client.post(
            "/api/v1/explain",
            json={
                "original_text": "The report is ready for review.",
                "corrected_text": "The report is ready for review.",
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["explanations"] == []
    finally:
        app.dependency_overrides.clear()


def test_openrouter_multiple_explanations_single_request():
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        body = json.loads(request.content.decode("utf-8"))
        assert body["response_format"]["type"] == "json_schema"
        return httpx.Response(
            200,
            json={
                "id": "gen-explain-1",
                "model": "openai/gpt-4o-mini",
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "explanations": [
                                        {
                                            "original": "she go",
                                            "corrected": "she goes",
                                            "category": "Grammar",
                                            "explanation": "Third-person singular subjects take 'goes' in present tense.",
                                            "rule": "Subject-verb agreement.",
                                        },
                                        {
                                            "original": "office",
                                            "corrected": "office.",
                                            "category": "Punctuation",
                                            "explanation": "Added a period at the end of the declarative sentence.",
                                            "rule": "End declarative sentences with a period.",
                                        },
                                    ]
                                }
                            )
                        }
                    }
                ],
                "usage": {"prompt_tokens": 110, "completion_tokens": 55, "total_tokens": 165},
            },
        )

    app.dependency_overrides[get_explanation_service] = lambda: ExplanationService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        )
    )
    try:
        res = client.post(
            "/api/v1/explain",
            json={
                "original_text": "she go to office",
                "corrected_text": "She goes to office.",
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert calls == 1
        assert data["is_mock"] is False
        assert data["model_used"] == "openai/gpt-4o-mini"
        assert data["usage"]["total_tokens"] == 165
        assert len(data["explanations"]) == 2
    finally:
        app.dependency_overrides.clear()


def test_openrouter_empty_explanation_response():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"content": json.dumps({"explanations": []})}}
                ]
            },
        )

    app.dependency_overrides[get_explanation_service] = lambda: ExplanationService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        )
    )
    try:
        res = client.post(
            "/api/v1/explain",
            json={"original_text": "Hello world.", "corrected_text": "Hello, world."},
        )
        assert res.status_code == 200
        assert res.json()["explanations"] == []
    finally:
        app.dependency_overrides.clear()


def test_openrouter_invalid_json_rejected():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": [{"message": {"content": "bad json"}}]})

    app.dependency_overrides[get_explanation_service] = lambda: ExplanationService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        )
    )
    try:
        res = client.post(
            "/api/v1/explain",
            json={"original_text": "she go", "corrected_text": "She goes."},
        )
        assert res.status_code == 502
    finally:
        app.dependency_overrides.clear()


def test_openrouter_missing_explanation_fields_rejected():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "explanations": [
                                        {
                                            "original": "she go",
                                            "corrected": "She goes.",
                                            "category": "Grammar",
                                        }
                                    ]
                                }
                            )
                        }
                    }
                ]
            },
        )

    app.dependency_overrides[get_explanation_service] = lambda: ExplanationService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        )
    )
    try:
        res = client.post(
            "/api/v1/explain",
            json={"original_text": "she go", "corrected_text": "She goes."},
        )
        assert res.status_code == 502
    finally:
        app.dependency_overrides.clear()


def test_openrouter_duplicate_explanations_rejected():
    dup = {
        "original": "she go",
        "corrected": "she goes",
        "category": "Grammar",
        "explanation": "Subject-verb agreement.",
        "rule": None,
    }

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": json.dumps({"explanations": [dup, dup]})}}]},
        )

    app.dependency_overrides[get_explanation_service] = lambda: ExplanationService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        )
    )
    try:
        res = client.post(
            "/api/v1/explain",
            json={"original_text": "she go", "corrected_text": "She goes."},
        )
        assert res.status_code == 502
        assert "Duplicate explanation" in res.json()["detail"]
    finally:
        app.dependency_overrides.clear()


def test_openrouter_unchanged_segment_rejected():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "explanations": [
                                        {
                                            "original": "same",
                                            "corrected": "same",
                                            "category": "Grammar",
                                            "explanation": "No change.",
                                            "rule": None,
                                        }
                                    ]
                                }
                            )
                        }
                    }
                ]
            },
        )

    app.dependency_overrides[get_explanation_service] = lambda: ExplanationService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        )
    )
    try:
        res = client.post(
            "/api/v1/explain",
            json={"original_text": "same here", "corrected_text": "Same here."},
        )
        assert res.status_code == 502
        assert "Unchanged segment" in res.json()["detail"]
    finally:
        app.dependency_overrides.clear()


def test_invalid_inputs_and_long_paragraph_handling():
    for bad in ("", "   \n\t "):
        res = client.post(
            "/api/v1/explain",
            json={"original_text": bad, "corrected_text": "Valid."},
        )
        assert res.status_code == 422

    too_long = "a" * 5001
    res_long = client.post(
        "/api/v1/explain",
        json={"original_text": too_long, "corrected_text": "Valid."},
    )
    assert res_long.status_code == 422

    app.dependency_overrides[get_explanation_service] = _mock_explain_override
    try:
        multi_orig = "i dont know teh date.\n\ncan we meet on friday"
        multi_corr = "I don't know the date.\n\nCan we meet on Friday?"
        res_multi = client.post(
            "/api/v1/explain",
            json={"original_text": multi_orig, "corrected_text": multi_corr},
        )
        assert res_multi.status_code == 200
        assert len(res_multi.json()["explanations"]) >= 1
    finally:
        app.dependency_overrides.clear()


def test_openrouter_error_propagation():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": {"message": "Rate limit"}})

    app.dependency_overrides[get_explanation_service] = lambda: ExplanationService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        )
    )
    try:
        res = client.post(
            "/api/v1/explain",
            json={"original_text": "she go", "corrected_text": "She goes."},
        )
        assert res.status_code == 429
    finally:
        app.dependency_overrides.clear()
