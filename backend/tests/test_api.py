import pytest
from fastapi.testclient import TestClient
from app.main import app

pytestmark = pytest.mark.usefixtures("mock_authenticated_ai_user")
client = TestClient(app)


def test_health_endpoint():
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["app_name"] == "Akshara Spudatha"
    assert data["mode"] == "mock"


def test_correct_grammar_only_without_tones():
    response = client.post(
        "/api/v1/correct",
        json={
            "text": "I am not feeling good, can I take a leave tomorrow and Friday?",
            "tones": [],
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["grammar_only"] == "I'm not feeling well. Can I take leave tomorrow and Friday?"
    assert data["tone_results"] == []
    assert data["is_mock"] is True


def test_correct_with_multiple_selected_tones():
    response = client.post(
        "/api/v1/correct",
        json={
            "text": "I am not feeling good, can I take a leave tomorrow and Friday?",
            "tones": ["natural", "polite", "professional"],
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["grammar_only"] == "I'm not feeling well. Can I take leave tomorrow and Friday?"
    returned_tones = [item["tone"] for item in data["tone_results"]]
    assert returned_tones == ["natural", "polite", "professional"]
    assert data["tone_results"][1]["corrected_text"] != data["tone_results"][2]["corrected_text"]


def test_correct_deduplicates_tones():
    response = client.post(
        "/api/v1/correct",
        json={
            "text": "i dont know teh answer",
            "tones": ["casual", "casual", "concise"],
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert [item["tone"] for item in data["tone_results"]] == ["casual", "concise"]
    assert "don't" in data["grammar_only"]
    assert "the" in data["grammar_only"]


def test_correct_rejects_empty_or_whitespace_input():
    response = client.post(
        "/api/v1/correct",
        json={"text": "   ", "tones": ["natural"]},
    )
    assert response.status_code == 422


def test_correct_rejects_invalid_tone():
    response = client.post(
        "/api/v1/correct",
        json={"text": "Hello world", "tones": ["grammar_only"]},
    )
    assert response.status_code == 422
