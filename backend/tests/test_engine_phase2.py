import pytest
from fastapi.testclient import TestClient
import pytest
from app.main import app

pytestmark = pytest.mark.usefixtures("mock_authenticated_ai_user")
from app.prompts import PromptMessages, build_grammar_prompt, build_tone_prompt
from app.schemas.correction import (
    TONE_ORDER,
    CorrectionRequest,
    ToneOption,
    ToneRewriteResult,
)
from app.services.correction_service import (
    BaseCorrectionProvider,
    CorrectionEngine,
    MockCorrectionProvider,
    get_correction_engine,
)
from app.services.response_service import ResponseService, ResponseValidationError
from app.services.validation_service import ValidationService

client = TestClient(app)


class FailingGrammarProvider(BaseCorrectionProvider):
    async def generate_batch(
        self,
        original_text: str,
        selected_tones: list[ToneOption],
        prompt: PromptMessages,
    ):
        raise RuntimeError("Simulated provider outage")

    async def generate_transformation(
        self,
        original_text: str,
        operation,
        prompt: PromptMessages,
    ):
        raise RuntimeError("Simulated provider outage")

    async def generate_explanations(
        self,
        original_text: str,
        corrected_text: str,
        prompt: PromptMessages,
    ):
        raise RuntimeError("Simulated provider outage")

    async def generate_email(
        self,
        topic: str,
        key_points: str,
        tone,
        prompt: PromptMessages,
    ):
        raise RuntimeError("Simulated provider outage")

    async def generate_translation(
        self,
        text: str,
        target_language,
        prompt: PromptMessages,
    ):
        raise RuntimeError("Simulated provider outage")

    async def generate_smart_reply(
        self,
        incoming_message: str,
        intended_reply: str | None,
        key_points: list[str],
        tone,
        prompt: PromptMessages,
    ):
        raise RuntimeError("Simulated provider outage")

    async def analyze_tone(
        self,
        text: str,
        context: str | None,
        prompt: PromptMessages,
    ):
        raise RuntimeError("Simulated provider outage")


def test_1_grammar_only_zero_selected_tones():
    res = client.post("/api/v1/correct", json={"text": "she go to work yesterday", "tones": []})
    assert res.status_code == 200
    data = res.json()
    assert data["grammar_only"] == "She goes to work yesterday."
    assert data["tone_results"] == []
    assert data["model_used"] == "mock"
    assert data["is_mock"] is True


def test_2_single_tone_processing():
    res = client.post(
        "/api/v1/correct",
        json={"text": "i need help with this report", "tones": ["formal"]},
    )
    assert res.status_code == 200
    data = res.json()
    assert len(data["tone_results"]) == 1
    assert data["tone_results"][0]["tone"] == "formal"
    assert "formally" in data["tone_results"][0]["corrected_text"].lower()


def test_3_multiple_tone_processing():
    res = client.post(
        "/api/v1/correct",
        json={
            "text": "I am not feeling good, can I take a leave tomorrow and Friday?",
            "tones": ["natural", "polite", "professional"],
        },
    )
    assert res.status_code == 200
    data = res.json()
    tones = [item["tone"] for item in data["tone_results"]]
    assert tones == ["natural", "polite", "professional"]
    outputs = {item["corrected_text"] for item in data["tone_results"]}
    assert len(outputs) == 3


def test_4_all_eight_tones_distinct_outputs():
    all_tones = [t.value for t in TONE_ORDER]
    res = client.post(
        "/api/v1/correct",
        json={
            "text": "I am not feeling good, can I take a leave tomorrow and Friday?",
            "tones": all_tones,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert [item["tone"] for item in data["tone_results"]] == all_tones
    unique_outputs = {item["corrected_text"] for item in data["tone_results"]}
    assert len(unique_outputs) == 8


def test_5_duplicate_tone_handling():
    res = client.post(
        "/api/v1/correct",
        json={"text": "please send teh file", "tones": ["polite", "polite", "concise"]},
    )
    assert res.status_code == 200
    assert [item["tone"] for item in res.json()["tone_results"]] == ["polite", "concise"]


def test_6_invalid_tone_rejection():
    res = client.post(
        "/api/v1/correct",
        json={"text": "Hello world", "tones": ["sarcastic"]},
    )
    assert res.status_code == 422


def test_7_empty_input_rejected():
    res = client.post("/api/v1/correct", json={"text": "", "tones": ["natural"]})
    assert res.status_code == 422


def test_8_whitespace_only_input_rejected():
    res = client.post("/api/v1/correct", json={"text": "   \n\t  ", "tones": ["natural"]})
    assert res.status_code == 422


def test_9_max_character_limit():
    valid_text = "a" * 5000
    ok_res = client.post("/api/v1/correct", json={"text": valid_text, "tones": []})
    assert ok_res.status_code == 200

    too_long = "a" * 5001
    err_res = client.post("/api/v1/correct", json={"text": too_long, "tones": []})
    assert err_res.status_code == 422


def test_10_original_text_preservation():
    original = "I am not feeling good, can I take a leave tomorrow and Friday?"
    res = client.post("/api/v1/correct", json={"text": original, "tones": ["casual"]})
    assert res.status_code == 200
    assert res.json()["original_text"] == original


def test_11_predictable_result_ordering():
    res = client.post(
        "/api/v1/correct",
        json={
            "text": "Can we meet tomorrow at 3 PM?",
            "tones": ["friendly", "natural", "formal", "simple"],
        },
    )
    assert res.status_code == 200
    assert [item["tone"] for item in res.json()["tone_results"]] == [
        "natural",
        "simple",
        "formal",
        "friendly",
    ]


def test_12_missing_tone_result_validation():
    service = ResponseService()
    with pytest.raises(ResponseValidationError, match="Missing tone results"):
        service.validate_and_build(
            original_text="Hello.",
            grammar_only="Hello.",
            tone_results=[
                ToneRewriteResult(
                    tone=ToneOption.NATURAL,
                    label="Natural",
                    description="Natural",
                    corrected_text="Hello there.",
                )
            ],
            requested_tones=[ToneOption.NATURAL, ToneOption.POLITE],
            model_used="mock",
            is_mock=True,
        )


def test_13_duplicate_result_validation():
    service = ResponseService()
    dup = ToneRewriteResult(
        tone=ToneOption.NATURAL,
        label="Natural",
        description="Natural",
        corrected_text="Hello there.",
    )
    with pytest.raises(ResponseValidationError, match="Duplicate tone result"):
        service.validate_and_build(
            original_text="Hello.",
            grammar_only="Hello.",
            tone_results=[dup, dup],
            requested_tones=[ToneOption.NATURAL],
            model_used="mock",
            is_mock=True,
        )


def test_14_mock_provider_error_handling():
    app.dependency_overrides[get_correction_engine] = lambda: CorrectionEngine(
        provider=FailingGrammarProvider()
    )
    try:
        res = client.post(
            "/api/v1/correct",
            json={"text": "Hello world", "tones": ["natural"]},
        )
        assert res.status_code == 502
        assert "Correction processing failed" in res.json()["detail"]
    finally:
        app.dependency_overrides.clear()


def test_15_multi_paragraph_input_preserves_breaks():
    multi = "i dont know teh date.\n\ncan we meet on friday"
    res = client.post(
        "/api/v1/correct",
        json={"text": multi, "tones": ["polite", "casual"]},
    )
    assert res.status_code == 200
    data = res.json()
    assert "\n\n" in data["grammar_only"]
    assert data["grammar_only"].endswith("?")
    for item in data["tone_results"]:
        assert "\n\n" in item["corrected_text"]


def test_prompt_builders_include_required_context():
    grammar_prompt = build_grammar_prompt("i doesnt know")
    assert "Grammar Correction Rules" in grammar_prompt.system
    assert "Meaning Preservation Rules" in grammar_prompt.system
    assert "i doesnt know" in grammar_prompt.user

    tone_prompt = build_tone_prompt(
        "i doesnt know",
        "I don't know.",
        ToneOption.PROFESSIONAL,
    )
    assert "professional" in tone_prompt.system
    assert "i doesnt know" in tone_prompt.user
    assert "I don't know." in tone_prompt.user


def test_validation_service_normalizes_unusual_whitespace():
    validator = ValidationService()
    validated = validator.validate(
        CorrectionRequest(text="  Hello   world \r\n\r\n   Second\tparagraph  ", tones=[])
    )
    assert validated.normalized_text == "Hello world\n\nSecond paragraph"
