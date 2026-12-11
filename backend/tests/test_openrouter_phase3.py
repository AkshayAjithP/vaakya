import json
import httpx
import pytest
from fastapi.testclient import TestClient
from app.core.config import Settings
from app.main import app

pytestmark = pytest.mark.usefixtures("mock_authenticated_ai_user")
from app.prompts import build_batch_correction_prompt
from app.providers import (
    MockCorrectionProvider,
    OpenRouterProvider,
    ProviderExecutionError,
)
from app.schemas.correction import TONE_ORDER, CorrectionRequest, ToneOption
from app.services.correction_service import (
    ConfigurationError,
    CorrectionEngine,
    build_provider,
    get_correction_engine,
)
from app.services.response_service import ResponseValidationError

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


def _openrouter_ok_payload(
    grammar_only: str,
    tone_results: list[dict[str, str]],
    model: str = "openai/gpt-4o-mini",
) -> dict:
    return {
        "id": "gen-test-12345",
        "model": model,
        "choices": [
            {
                "message": {
                    "role": "assistant",
                    "content": json.dumps(
                        {
                            "grammar_only": grammar_only,
                            "tone_results": tone_results,
                        }
                    ),
                }
            }
        ],
        "usage": {
            "prompt_tokens": 120,
            "completion_tokens": 65,
            "total_tokens": 185,
            "cost": 0.00021,
        },
    }


@pytest.mark.anyio
async def test_1_successful_openrouter_single_batch_request():
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        assert request.url.path == "/api/v1/chat/completions"
        assert request.headers["authorization"] == "Bearer sk-or-test-key"
        return httpx.Response(
            200,
            json=_openrouter_ok_payload(
                grammar_only="I'm not feeling well. Can I take leave tomorrow and Friday?",
                tone_results=[
                    {
                        "tone": "natural",
                        "corrected_text": "I'm not feeling well. Can I take leave tomorrow and Friday?",
                    },
                    {
                        "tone": "professional",
                        "corrected_text": "I'm feeling unwell and would like to request leave for tomorrow and Friday.",
                    },
                ],
                model="openai/gpt-4o-mini-2024-07-18",
            ),
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as mock_http:
        provider = OpenRouterProvider(_ai_settings(), client=mock_http)
        engine = CorrectionEngine(provider=provider)
        result = await engine.process(
            CorrectionRequest(
                text="I am not feeling good, can I take a leave tomorrow and Friday?",
                tones=[ToneOption.NATURAL, ToneOption.PROFESSIONAL],
            )
        )

    assert calls == 1  # One correction uses one AI request
    assert result.is_mock is False
    assert result.model_used == "openai/gpt-4o-mini-2024-07-18"
    assert result.grammar_only == "I'm not feeling well. Can I take leave tomorrow and Friday?"
    assert [t.tone for t in result.tone_results] == [ToneOption.NATURAL, ToneOption.PROFESSIONAL]
    assert result.usage is not None
    assert result.usage.generation_id == "gen-test-12345"
    assert result.usage.total_tokens == 185
    assert result.usage.cost == pytest.approx(0.00021)


@pytest.mark.anyio
async def test_2_openrouter_grammar_only_zero_tones():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json=_openrouter_ok_payload(
                grammar_only="She goes to the office every Monday.",
                tone_results=[],
            ),
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as mock_http:
        engine = CorrectionEngine(provider=OpenRouterProvider(_ai_settings(), client=mock_http))
        res = await engine.process(CorrectionRequest(text="she go to office every monday", tones=[]))
    assert res.grammar_only == "She goes to the office every Monday."
    assert res.tone_results == []


@pytest.mark.anyio
async def test_3_and_4_and_5_single_multiple_and_all_eight_tones():
    all_tones = list(TONE_ORDER)

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json=_openrouter_ok_payload(
                grammar_only="Please send the report by 5 PM.",
                tone_results=[
                    {"tone": t.value, "corrected_text": f"[{t.value}] Please send the report by 5 PM."}
                    for t in all_tones
                ],
            ),
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as mock_http:
        engine = CorrectionEngine(provider=OpenRouterProvider(_ai_settings(), client=mock_http))
        res = await engine.process(CorrectionRequest(text="please send report by 5pm", tones=all_tones))
    assert [item.tone for item in res.tone_results] == all_tones


@pytest.mark.anyio
async def test_6_json_schema_fallback_to_json_object():
    attempts = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        body = json.loads(request.content.decode("utf-8"))
        if attempts == 1:
            assert body["response_format"]["type"] == "json_schema"
            return httpx.Response(400, json={"error": {"message": "json_schema is not supported"}})
        assert body["response_format"]["type"] == "json_object"
        return httpx.Response(
            200,
            json=_openrouter_ok_payload(
                grammar_only="Hello there.",
                tone_results=[{"tone": "friendly", "corrected_text": "Hi there!"}],
            ),
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as mock_http:
        engine = CorrectionEngine(provider=OpenRouterProvider(_ai_settings(), client=mock_http))
        res = await engine.process(CorrectionRequest(text="hello there", tones=[ToneOption.FRIENDLY]))
    assert attempts == 2
    assert res.tone_results[0].corrected_text == "Hi there!"


@pytest.mark.anyio
async def test_7_invalid_json_handling():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": "not valid json"}}]},
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as mock_http:
        engine = CorrectionEngine(
            provider=OpenRouterProvider(_ai_settings(openrouter_max_retries=0), client=mock_http)
        )
        with pytest.raises(ProviderExecutionError, match="invalid JSON"):
            await engine.process(CorrectionRequest(text="hello", tones=[]))


@pytest.mark.anyio
async def test_8_missing_grammar_only():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": json.dumps({"tone_results": []})}}]},
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as mock_http:
        engine = CorrectionEngine(
            provider=OpenRouterProvider(_ai_settings(openrouter_max_retries=0), client=mock_http)
        )
        with pytest.raises(ProviderExecutionError, match="grammar_only"):
            await engine.process(CorrectionRequest(text="hello", tones=[]))


@pytest.mark.anyio
async def test_9_missing_selected_tone():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json=_openrouter_ok_payload(
                grammar_only="Hello.",
                tone_results=[{"tone": "natural", "corrected_text": "Hello."}],
            ),
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as mock_http:
        engine = CorrectionEngine(provider=OpenRouterProvider(_ai_settings(), client=mock_http))
        with pytest.raises(ResponseValidationError, match="Missing tone results"):
            await engine.process(
                CorrectionRequest(text="hello", tones=[ToneOption.NATURAL, ToneOption.POLITE])
            )


@pytest.mark.anyio
async def test_10_duplicate_tone_response():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json=_openrouter_ok_payload(
                grammar_only="Hello.",
                tone_results=[
                    {"tone": "natural", "corrected_text": "Hello."},
                    {"tone": "natural", "corrected_text": "Hi."},
                ],
            ),
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as mock_http:
        engine = CorrectionEngine(provider=OpenRouterProvider(_ai_settings(), client=mock_http))
        with pytest.raises(ResponseValidationError, match="Duplicate tone result"):
            await engine.process(CorrectionRequest(text="hello", tones=[ToneOption.NATURAL]))


@pytest.mark.anyio
async def test_11_and_12_non_retryable_401_and_402():
    for status_code, expected_msg in (
        (401, "authentication failed"),
        (402, "insufficient credits"),
    ):
        calls = 0

        def handler(_request: httpx.Request, code=status_code) -> httpx.Response:
            nonlocal calls
            calls += 1
            return httpx.Response(code, json={"error": {"message": "error"}})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as mock_http:
            engine = CorrectionEngine(provider=OpenRouterProvider(_ai_settings(), client=mock_http))
            with pytest.raises(ProviderExecutionError, match=expected_msg):
                await engine.process(CorrectionRequest(text="hello", tones=[]))
        assert calls == 1  # Must not retry 401/402


@pytest.mark.anyio
async def test_13_rate_limiting_retries_then_fails():
    calls = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(429, json={"error": {"message": "Rate limit"}})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as mock_http:
        engine = CorrectionEngine(
            provider=OpenRouterProvider(_ai_settings(openrouter_max_retries=1), client=mock_http)
        )
        with pytest.raises(ProviderExecutionError, match="rate limit"):
            await engine.process(CorrectionRequest(text="hello", tones=[]))
    assert calls == 2


@pytest.mark.anyio
async def test_14_timeout_handling():
    def handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out")

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as mock_http:
        engine = CorrectionEngine(
            provider=OpenRouterProvider(_ai_settings(openrouter_max_retries=0), client=mock_http)
        )
        with pytest.raises(ProviderExecutionError, match="timed out") as exc_info:
            await engine.process(CorrectionRequest(text="hello", tones=[]))
    assert exc_info.value.status_code == 504


@pytest.mark.anyio
async def test_15_network_failure_handling():
    def handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused")

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as mock_http:
        engine = CorrectionEngine(
            provider=OpenRouterProvider(_ai_settings(openrouter_max_retries=0), client=mock_http)
        )
        with pytest.raises(ProviderExecutionError, match="network error") as exc_info:
            await engine.process(CorrectionRequest(text="hello", tones=[]))
    assert exc_info.value.status_code == 502


@pytest.mark.anyio
async def test_16_empty_ai_response():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": []})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as mock_http:
        engine = CorrectionEngine(
            provider=OpenRouterProvider(_ai_settings(openrouter_max_retries=0), client=mock_http)
        )
        with pytest.raises(ProviderExecutionError, match="no choices"):
            await engine.process(CorrectionRequest(text="hello", tones=[]))


def test_17_meaning_preservation_prompt_and_mock_regression():
    prompt = build_batch_correction_prompt(
        "I am not feeling good, can I take a leave tomorrow and Friday?",
        [ToneOption.NATURAL, ToneOption.PROFESSIONAL],
    )
    assert "Meaning Preservation Rules" in prompt.system
    assert "Do not add assumptions or invent missing information." in prompt.system
    assert "tomorrow and Friday" in prompt.user

    res = client.post(
        "/api/v1/correct",
        json={
            "text": "I am not feeling good, can I take a leave tomorrow and Friday?",
            "tones": ["natural", "professional"],
        },
    )
    assert res.status_code == 200
    natural_text = res.json()["tone_results"][0]["corrected_text"]
    assert "today" not in natural_text.lower()


def test_18_and_19_provider_selection_through_config():
    mock_provider = build_provider(Settings(use_mock_ai=True))
    assert isinstance(mock_provider, MockCorrectionProvider)

    ai_provider = build_provider(_ai_settings())
    assert isinstance(ai_provider, OpenRouterProvider)

    with pytest.raises(ConfigurationError, match="OPENROUTER_API_KEY"):
        build_provider(Settings(use_mock_ai=False, openrouter_api_key=""))


def test_route_maps_provider_error_to_http_status():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"error": {"message": "Invalid key"}})

    async def override_engine() -> CorrectionEngine:
        return CorrectionEngine(
            provider=OpenRouterProvider(
                _ai_settings(),
                client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
            )
        )

    app.dependency_overrides[get_correction_engine] = override_engine
    try:
        res = client.post("/api/v1/correct", json={"text": "Hello", "tones": ["natural"]})
        assert res.status_code == 502
        assert "sk-or-test-key" not in res.text
    finally:
        app.dependency_overrides.clear()
