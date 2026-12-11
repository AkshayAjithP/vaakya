import json
import httpx
import pytest
from fastapi.testclient import TestClient
from app.core.config import Settings
from app.main import app

pytestmark = pytest.mark.usefixtures("mock_authenticated_ai_user")
from app.providers import MockCorrectionProvider, OpenRouterProvider
from app.services.transformation_service import (
    TransformationService,
    get_transformation_service,
)

client = TestClient(app)


def _ai_settings(**overrides) -> Settings:
    defaults = {
        "use_mock_ai": False,
        "openrouter_api_key": "sk-or-test-key",
        "openrouter_base_url": "https://openrouter.ai/api/v1",
        "openrouter_model": "openai/gpt-4o-mini",
        "openrouter_timeout": 10.0,
        "openrouter_max_retries": 1,
    }
    defaults.update(overrides)
    return Settings(**defaults)


def _mock_transform_override():
    return TransformationService(provider=MockCorrectionProvider())


def test_mock_rephrase_returns_three_distinct_alternatives():
    app.dependency_overrides[get_transformation_service] = _mock_transform_override
    try:
        res = client.post(
            "/api/v1/transform",
            json={
                "text": "I am not feeling well today, so I need to rest.",
                "operation": "rephrase",
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["operation"] == "rephrase"
        assert data["is_mock"] is True
        assert len(data["results"]) == 3
        texts = {item["text"] for item in data["results"]}
        assert len(texts) == 3
    finally:
        app.dependency_overrides.clear()


def test_mock_shorten_returns_three_alternatives():
    app.dependency_overrides[get_transformation_service] = _mock_transform_override
    try:
        res = client.post(
            "/api/v1/transform",
            json={
                "text": "Due to the fact that we are currently experiencing delays, the meeting on Friday at 3 PM will be moved.",
                "operation": "shorten",
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["operation"] == "shorten"
        assert len(data["results"]) == 3
        assert len({item["text"] for item in data["results"]}) == 3
    finally:
        app.dependency_overrides.clear()


def test_mock_expand_returns_two_alternatives():
    app.dependency_overrides[get_transformation_service] = _mock_transform_override
    try:
        res = client.post(
            "/api/v1/transform",
            json={
                "text": "Please review the attached report before Friday.",
                "operation": "expand",
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["operation"] == "expand"
        assert len(data["results"]) == 2
        assert len({item["text"] for item in data["results"]}) == 2
    finally:
        app.dependency_overrides.clear()


def test_invalid_operation_rejected():
    res = client.post(
        "/api/v1/transform",
        json={"text": "Hello world.", "operation": "summarize"},
    )
    assert res.status_code == 422


def test_empty_and_whitespace_input_rejected():
    for bad_text in ("", "   \n\t "):
        res = client.post(
            "/api/v1/transform",
            json={"text": bad_text, "operation": "rephrase"},
        )
        assert res.status_code == 422


def test_long_input_boundary():
    app.dependency_overrides[get_transformation_service] = _mock_transform_override
    try:
        ok_res = client.post(
            "/api/v1/transform",
            json={"text": "word " * 999 + "end", "operation": "shorten"},
        )
        assert ok_res.status_code == 200

        err_res = client.post(
            "/api/v1/transform",
            json={"text": "a" * 5001, "operation": "shorten"},
        )
        assert err_res.status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_openrouter_transform_success_single_request():
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        body = json.loads(request.content.decode("utf-8"))
        assert body["response_format"]["type"] == "json_schema"
        return httpx.Response(
            200,
            json={
                "id": "gen-transform-1",
                "model": "openai/gpt-4o-mini",
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "results": [
                                        {"id": "1", "text": "Option one."},
                                        {"id": "2", "text": "Option two."},
                                        {"id": "3", "text": "Option three."},
                                    ]
                                }
                            )
                        }
                    }
                ],
                "usage": {"prompt_tokens": 90, "completion_tokens": 40, "total_tokens": 130},
            },
        )

    app.dependency_overrides[get_transformation_service] = lambda: TransformationService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        )
    )
    try:
        res = client.post(
            "/api/v1/transform",
            json={"text": "This is a test sentence.", "operation": "rephrase"},
        )
        assert res.status_code == 200
        data = res.json()
        assert calls == 1
        assert data["is_mock"] is False
        assert data["model_used"] == "openai/gpt-4o-mini"
        assert data["usage"]["total_tokens"] == 130
        assert [item["text"] for item in data["results"]] == [
            "Option one.",
            "Option two.",
            "Option three.",
        ]
    finally:
        app.dependency_overrides.clear()


def test_openrouter_duplicate_results_rejected():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "results": [
                                        {"id": "1", "text": "Same text."},
                                        {"id": "2", "text": "Same text."},
                                        {"id": "3", "text": "Different text."},
                                    ]
                                }
                            )
                        }
                    }
                ]
            },
        )

    app.dependency_overrides[get_transformation_service] = lambda: TransformationService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        )
    )
    try:
        res = client.post(
            "/api/v1/transform",
            json={"text": "Hello world.", "operation": "rephrase"},
        )
        assert res.status_code == 502
        assert "Duplicate alternative" in res.json()["detail"]
    finally:
        app.dependency_overrides.clear()


def test_openrouter_empty_alternative_rejected():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "results": [
                                        {"id": "1", "text": "Valid option."},
                                        {"id": "2", "text": "   "},
                                    ]
                                }
                            )
                        }
                    }
                ]
            },
        )

    app.dependency_overrides[get_transformation_service] = lambda: TransformationService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        )
    )
    try:
        res = client.post(
            "/api/v1/transform",
            json={"text": "Hello world.", "operation": "expand"},
        )
        assert res.status_code == 502
        assert "Empty alternative" in res.json()["detail"]
    finally:
        app.dependency_overrides.clear()


def test_openrouter_wrong_count_rejected():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {"results": [{"id": "1", "text": "Only one."}]}
                            )
                        }
                    }
                ]
            },
        )

    app.dependency_overrides[get_transformation_service] = lambda: TransformationService(
        provider=OpenRouterProvider(
            _ai_settings(),
            client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        )
    )
    try:
        res = client.post(
            "/api/v1/transform",
            json={"text": "Hello world.", "operation": "expand"},
        )
        assert res.status_code == 502
        assert "Expected 2 alternatives" in res.json()["detail"]
    finally:
        app.dependency_overrides.clear()


def test_openrouter_error_propagation():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": {"message": "Rate limited"}})

    app.dependency_overrides[get_transformation_service] = lambda: TransformationService(
        provider=OpenRouterProvider(
            _ai_settings(openrouter_max_retries=0),
            client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        )
    )
    try:
        res = client.post(
            "/api/v1/transform",
            json={"text": "Hello world.", "operation": "shorten"},
        )
        assert res.status_code == 429
    finally:
        app.dependency_overrides.clear()
