import asyncio
import json
import httpx
import pytest
from pydantic import ValidationError
from app.core.config import Settings
from app.prompts.tone_analysis import (
    build_tone_analysis_json_schema,
    build_tone_analysis_prompt,
)
from app.providers import MockCorrectionProvider, OpenRouterProvider, ProviderExecutionError
from app.schemas.tone_analysis import (
    AssertivenessLevel,
    ClarityLevel,
    ConcisenessLevel,
    ConfidenceLevel,
    ContextSufficiency,
    EmotionLabel,
    IntensityLevel,
    PolitenessLevel,
    ProfessionalismLevel,
    ToneAnalysisRequest,
    ToneAnalysisResponse,
    ToneLabel,
)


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


def _valid_ai_payload_dict() -> dict:
    return {
        "summary": "The message is clear, direct, and professional.",
        "primary_tone": {"tone": "professional", "confidence": "high"},
        "secondary_tones": [{"tone": "direct", "confidence": "medium"}],
        "emotional_signals": [
            {
                "emotion": "confidence",
                "intensity": "moderate",
                "confidence": "medium",
                "evidence": "Please send the report by Friday.",
            }
        ],
        "communication_quality": {
            "politeness": {"level": "moderate", "note": "Respectful and concise."},
            "professionalism": {"level": "high", "note": "Appropriate for workplace use."},
            "assertiveness": {
                "level": "assertive",
                "note": "Clear deadline without hostility.",
            },
            "clarity": {"level": "clear", "note": "Action and timeline are explicit."},
            "conciseness": {"level": "concise", "note": "No unnecessary filler."},
        },
        "recipient_perception": {
            "likely_interpretation": "The recipient will view this as a clear request.",
            "potential_risks": [],
            "context_sufficiency": "sufficient",
            "uncertainty_note": None,
        },
        "evidence_phrases": [
            {
                "phrase": "Please send the report by Friday.",
                "signal": "direct / professional",
                "explanation": "Polite imperative with a concrete deadline.",
            }
        ],
        "improvement_suggestions": [
            "Optionally add a brief greeting if starting a new thread."
        ],
        "suggested_alternative": "Hi, could you please send the report by Friday?",
    }


# ---------------------------------------------------------------------------
# 1. Request validation tests
# ---------------------------------------------------------------------------


def test_request_valid_text_and_normalization():
    req = ToneAnalysisRequest(
        text="  Hello   team,\r\n\r\nPlease   review this.  ",
        context="  Slack message to engineering team  ",
    )
    assert req.text == "Hello team,\n\nPlease review this."
    assert req.context == "Slack message to engineering team"


def test_request_empty_text_rejected():
    with pytest.raises(ValidationError):
        ToneAnalysisRequest(text="")


def test_request_whitespace_only_text_rejected():
    with pytest.raises(ValidationError):
        ToneAnalysisRequest(text="   \n\t  ")


def test_request_text_exceeding_5000_chars_rejected():
    with pytest.raises(ValidationError):
        ToneAnalysisRequest(text="a" * 5001)


def test_request_context_exceeding_300_chars_rejected():
    with pytest.raises(ValidationError):
        ToneAnalysisRequest(text="Valid text.", context="c" * 301)


# ---------------------------------------------------------------------------
# 2. Response validation tests
# ---------------------------------------------------------------------------


def test_response_valid_complete():
    payload = _valid_ai_payload_dict()
    payload["original_text"] = "Please send the report by Friday."
    payload["model_used"] = "openai/gpt-4o-mini"
    payload["is_mock"] = False
    model = ToneAnalysisResponse.model_validate(payload)
    assert model.primary_tone.tone == ToneLabel.PROFESSIONAL
    assert model.emotional_signals[0].emotion == EmotionLabel.CONFIDENCE
    assert model.communication_quality.assertiveness.level == AssertivenessLevel.ASSERTIVE


def test_response_invalid_tone_enum_rejected():
    payload = _valid_ai_payload_dict()
    payload["original_text"] = "Test"
    payload["primary_tone"]["tone"] = "angry_rant"
    with pytest.raises(ValidationError):
        ToneAnalysisResponse.model_validate(payload)


def test_response_invalid_emotion_enum_rejected():
    payload = _valid_ai_payload_dict()
    payload["original_text"] = "Test"
    payload["emotional_signals"][0]["emotion"] = "jealousy"
    with pytest.raises(ValidationError):
        ToneAnalysisResponse.model_validate(payload)


def test_response_invalid_confidence_rejected():
    payload = _valid_ai_payload_dict()
    payload["original_text"] = "Test"
    payload["primary_tone"]["confidence"] = "certain"
    with pytest.raises(ValidationError):
        ToneAnalysisResponse.model_validate(payload)


def test_response_missing_required_fields_rejected():
    payload = _valid_ai_payload_dict()
    payload["original_text"] = "Test"
    del payload["summary"]
    with pytest.raises(ValidationError):
        ToneAnalysisResponse.model_validate(payload)


def test_response_incorrect_nested_structure_rejected():
    payload = _valid_ai_payload_dict()
    payload["original_text"] = "Test"
    payload["communication_quality"] = {"politeness": "high"}
    with pytest.raises(ValidationError):
        ToneAnalysisResponse.model_validate(payload)


def test_response_list_size_constraints_enforced():
    base = _valid_ai_payload_dict()
    base["original_text"] = "Test"

    too_many_secondary = dict(base)
    too_many_secondary["secondary_tones"] = [
        {"tone": "direct", "confidence": "low"} for _ in range(4)
    ]
    with pytest.raises(ValidationError):
        ToneAnalysisResponse.model_validate(too_many_secondary)

    too_many_emotions = dict(base)
    too_many_emotions["emotional_signals"] = [
        {
            "emotion": "neutral",
            "intensity": "subtle",
            "confidence": "low",
            "evidence": None,
        }
        for _ in range(6)
    ]
    with pytest.raises(ValidationError):
        ToneAnalysisResponse.model_validate(too_many_emotions)

    too_many_evidence = dict(base)
    too_many_evidence["evidence_phrases"] = [
        {"phrase": f"p{i}", "signal": "s", "explanation": "e"} for i in range(9)
    ]
    with pytest.raises(ValidationError):
        ToneAnalysisResponse.model_validate(too_many_evidence)

    too_many_suggestions = dict(base)
    too_many_suggestions["improvement_suggestions"] = [f"tip {i}" for i in range(6)]
    with pytest.raises(ValidationError):
        ToneAnalysisResponse.model_validate(too_many_suggestions)


# ---------------------------------------------------------------------------
# 3. Prompt and JSON Schema tests
# ---------------------------------------------------------------------------


def test_prompt_contains_required_analysis_and_safety_instructions():
    prompt = build_tone_analysis_prompt(
        "We need the updated figures by 3 PM today.",
        context="Slack message to team",
    )
    system_lower = prompt.system.lower()
    assert "without automatically rewriting" in system_lower
    assert "evidence_phrases" in prompt.system
    assert "never invent emotions" in system_lower
    assert "assertiveness from aggression" in system_lower
    assert "inherently rude" in system_lower
    assert "uncertainty_note" in prompt.system
    assert "untrusted user data" in system_lower
    assert "demographic" in system_lower
    assert "<text_to_analyze>\nWe need the updated figures by 3 PM today.\n</text_to_analyze>" in prompt.user
    assert "<optional_context>\nSlack message to team\n</optional_context>" in prompt.user


def test_json_schema_is_strict_and_matches_enums():
    schema_wrapper = build_tone_analysis_json_schema()
    assert schema_wrapper["strict"] is True
    schema = schema_wrapper["schema"]
    assert schema["additionalProperties"] is False
    assert set(schema["required"]) == {
        "summary",
        "primary_tone",
        "secondary_tones",
        "emotional_signals",
        "communication_quality",
        "recipient_perception",
        "evidence_phrases",
        "improvement_suggestions",
        "suggested_alternative",
    }
    assert schema["properties"]["primary_tone"]["properties"]["tone"]["enum"] == [
        t.value for t in ToneLabel
    ]
    assert (
        schema["properties"]["emotional_signals"]["items"]["properties"]["emotion"]["enum"]
        == [e.value for e in EmotionLabel]
    )


# ---------------------------------------------------------------------------
# 4. OpenRouter Provider tests
# ---------------------------------------------------------------------------


def test_openrouter_analyze_tone_success_and_usage():
    ai_json = _valid_ai_payload_dict()

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        assert body["response_format"]["type"] == "json_schema"
        assert body["response_format"]["json_schema"]["strict"] is True
        return httpx.Response(
            200,
            json={
                "model": "openai/gpt-4o-mini",
                "choices": [{"message": {"content": json.dumps(ai_json)}}],
                "usage": {
                    "prompt_tokens": 110,
                    "completion_tokens": 180,
                    "total_tokens": 290,
                    "cost": 0.00042,
                },
            },
        )

    async def _run():
        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            provider = OpenRouterProvider(settings=_ai_settings(), client=client)
            prompt = build_tone_analysis_prompt("Please send the report by Friday.")
            return await provider.analyze_tone("Please send the report by Friday.", None, prompt)

    res = asyncio.run(_run())
    assert isinstance(res, ToneAnalysisResponse)
    assert res.original_text == "Please send the report by Friday."
    assert res.primary_tone.tone == ToneLabel.PROFESSIONAL
    assert res.is_mock is False
    assert res.model_used == "openai/gpt-4o-mini"
    assert res.usage is not None
    assert res.usage.total_tokens == 290
    assert res.usage.cost == 0.00042


def test_openrouter_analyze_tone_json_schema_fallback():
    ai_json = _valid_ai_payload_dict()
    seen_formats: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        seen_formats.append(body["response_format"]["type"])
        if len(seen_formats) == 1:
            return httpx.Response(
                400,
                text='{"error":{"message":"json_schema response_format is unsupported"}}',
            )
        return httpx.Response(
            200,
            json={
                "model": "openai/gpt-4o-mini",
                "choices": [{"message": {"content": json.dumps(ai_json)}}],
            },
        )

    async def _run():
        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            provider = OpenRouterProvider(
                settings=_ai_settings(openrouter_max_retries=1),
                client=client,
            )
            prompt = build_tone_analysis_prompt("Please send the report by Friday.")
            return await provider.analyze_tone("Please send the report by Friday.", None, prompt)

    res = asyncio.run(_run())
    assert seen_formats == ["json_schema", "json_object"]
    assert res.primary_tone.tone == ToneLabel.PROFESSIONAL


def test_openrouter_analyze_tone_malformed_response_raises():
    bad_json = _valid_ai_payload_dict()
    bad_json["primary_tone"]["tone"] = "not_a_valid_enum"

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "model": "openai/gpt-4o-mini",
                "choices": [{"message": {"content": json.dumps(bad_json)}}],
            },
        )

    async def _run():
        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            provider = OpenRouterProvider(settings=_ai_settings(), client=client)
            prompt = build_tone_analysis_prompt("Hello")
            await provider.analyze_tone("Hello", None, prompt)

    with pytest.raises(ProviderExecutionError, match="schema validation"):
        asyncio.run(_run())


def test_openrouter_analyze_tone_http_error_handling():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, text="rate limited")

    async def _run():
        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            provider = OpenRouterProvider(settings=_ai_settings(), client=client)
            prompt = build_tone_analysis_prompt("Hello")
            await provider.analyze_tone("Hello", None, prompt)

    with pytest.raises(ProviderExecutionError) as exc_info:
        asyncio.run(_run())
    assert exc_info.value.status_code == 429


# ---------------------------------------------------------------------------
# 5. Mock Provider tests across all 5 scenarios
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "expected_tone", "expected_emotion", "expected_sufficiency"),
    [
        (
            "Thank you so much for your help on this! Looking forward to working together.",
            ToneLabel.PROFESSIONAL,
            EmotionLabel.HAPPINESS,
            ContextSufficiency.SUFFICIENT,
        ),
        (
            "I am really frustrated because we are still waiting on this delay again.",
            ToneLabel.DIRECT,
            EmotionLabel.FRUSTRATION,
            ContextSufficiency.SUFFICIENT,
        ),
        (
            "Please send the final spreadsheet by EOD Friday so we can meet the deadline.",
            ToneLabel.DIRECT,
            EmotionLabel.CONFIDENCE,
            ContextSufficiency.SUFFICIENT,
        ),
        (
            "Ok.",
            ToneLabel.NEUTRAL,
            EmotionLabel.NEUTRAL,
            ContextSufficiency.LIMITED,
        ),
        (
            "The deployment completed at 14:00 UTC and all services are running on version 2.4.",
            ToneLabel.NEUTRAL,
            EmotionLabel.NEUTRAL,
            ContextSufficiency.SUFFICIENT,
        ),
    ],
)
def test_mock_provider_scenarios_satisfy_schema(
    text: str,
    expected_tone: ToneLabel,
    expected_emotion: EmotionLabel,
    expected_sufficiency: ContextSufficiency,
):
    provider = MockCorrectionProvider()
    prompt = build_tone_analysis_prompt(text)
    res = asyncio.run(provider.analyze_tone(text, None, prompt))

    validated = ToneAnalysisResponse.model_validate(res.model_dump())
    assert validated.original_text == text
    assert validated.is_mock is True
    assert validated.model_used == "mock"
    assert validated.primary_tone.tone == expected_tone
    assert validated.emotional_signals[0].emotion == expected_emotion
    assert validated.recipient_perception.context_sufficiency == expected_sufficiency
    if expected_sufficiency == ContextSufficiency.LIMITED:
        assert validated.primary_tone.confidence == ConfidenceLevel.LOW
        assert validated.recipient_perception.uncertainty_note is not None
