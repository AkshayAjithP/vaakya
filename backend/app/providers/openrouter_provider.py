import json
import logging
import re
from typing import Any, Callable, TypeVar
import httpx
from pydantic import ValidationError
from app.core.config import Settings
from app.prompts import PromptMessages, build_correction_json_schema
from app.prompts.email import build_email_json_schema
from app.prompts.explanations import build_explanation_json_schema
from app.prompts.smart_reply import build_smart_reply_json_schema
from app.prompts.tone_analysis import build_tone_analysis_json_schema
from app.prompts.transformations import build_transformation_json_schema
from app.prompts.translation import build_translation_json_schema
from app.providers.base import (
    BaseCorrectionProvider,
    ProviderBatchResult,
    ProviderEmailResult,
    ProviderExecutionError,
    ProviderExplanationResult,
    ProviderSmartReplyResult,
    ProviderTransformResult,
    ProviderTranslationResult,
)
from app.schemas.correction import (
    TONE_METADATA,
    ToneOption,
    ToneRewriteResult,
    UsageMetadata,
)
from app.schemas.email import EmailTone
from app.schemas.explanations import ExplanationItem
from app.schemas.smart_reply import ReplyTone
from app.schemas.tone_analysis import ToneAnalysisResponse
from app.schemas.transformations import TransformationItem, TransformationOperation
from app.schemas.translation import TargetLanguage

logger = logging.getLogger(__name__)

_NON_RETRYABLE_STATUS_CODES = {400, 401, 402, 403, 404}
_RETRYABLE_STATUS_CODES = {408, 429, 500, 502, 503, 504}
T = TypeVar("T")


class OpenRouterProvider(BaseCorrectionProvider):
    """Production OpenRouter Chat Completions provider for batch correction and transformations."""

    is_mock = False

    def __init__(
        self,
        settings: Settings,
        client: httpx.AsyncClient | None = None,
        model_override: str | None = None,
    ) -> None:
        settings.validate_openrouter_config()
        self.settings = settings
        resolved_model = (model_override or settings.openrouter_model).strip()
        if not resolved_model:
            raise ValueError("OPENROUTER_MODEL or a resolved AI model is required.")
        self.model_name = resolved_model
        self._external_client = client

    async def generate_batch(
        self,
        original_text: str,
        selected_tones: list[ToneOption],
        prompt: PromptMessages,
    ) -> ProviderBatchResult:
        _ = original_text
        json_schema = build_correction_json_schema(selected_tones)
        return await self._execute_structured_request(
            prompt=prompt,
            json_schema=json_schema,
            parser=self._parse_batch_response,
        )

    async def generate_transformation(
        self,
        original_text: str,
        operation: TransformationOperation,
        prompt: PromptMessages,
    ) -> ProviderTransformResult:
        _ = original_text
        json_schema = build_transformation_json_schema(operation)
        return await self._execute_structured_request(
            prompt=prompt,
            json_schema=json_schema,
            parser=self._parse_transformation_response,
        )

    async def generate_explanations(
        self,
        original_text: str,
        corrected_text: str,
        prompt: PromptMessages,
    ) -> ProviderExplanationResult:
        _ = (original_text, corrected_text)
        json_schema = build_explanation_json_schema()
        return await self._execute_structured_request(
            prompt=prompt,
            json_schema=json_schema,
            parser=self._parse_explanation_response,
        )

    async def generate_email(
        self,
        topic: str,
        key_points: str,
        tone: EmailTone,
        prompt: PromptMessages,
    ) -> ProviderEmailResult:
        _ = (topic, key_points, tone)
        json_schema = build_email_json_schema()
        return await self._execute_structured_request(
            prompt=prompt,
            json_schema=json_schema,
            parser=self._parse_email_response,
        )

    async def generate_translation(
        self,
        text: str,
        target_language: TargetLanguage,
        prompt: PromptMessages,
    ) -> ProviderTranslationResult:
        _ = (text, target_language)
        json_schema = build_translation_json_schema()
        return await self._execute_structured_request(
            prompt=prompt,
            json_schema=json_schema,
            parser=self._parse_translation_response,
        )

    async def generate_smart_reply(
        self,
        incoming_message: str,
        intended_reply: str | None,
        key_points: list[str],
        tone: ReplyTone,
        prompt: PromptMessages,
    ) -> ProviderSmartReplyResult:
        _ = (incoming_message, intended_reply, key_points, tone)
        json_schema = build_smart_reply_json_schema()
        return await self._execute_structured_request(
            prompt=prompt,
            json_schema=json_schema,
            parser=self._parse_smart_reply_response,
        )

    async def analyze_tone(
        self,
        text: str,
        context: str | None,
        prompt: PromptMessages,
    ) -> ToneAnalysisResponse:
        _ = context
        json_schema = build_tone_analysis_json_schema()
        return await self._execute_structured_request(
            prompt=prompt,
            json_schema=json_schema,
            parser=lambda data: self._parse_tone_analysis_response(data, original_text=text),
        )

    async def _execute_structured_request(
        self,
        *,
        prompt: PromptMessages,
        json_schema: dict[str, Any],
        parser: Callable[[dict[str, Any]], T],
    ) -> T:
        endpoint = f"{self.settings.openrouter_base_url.rstrip('/')}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.settings.openrouter_api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://akshara-spudatha.local",
            "X-Title": self.settings.app_name,
        }

        use_json_schema = True
        max_attempts = max(1, self.settings.openrouter_max_retries + 1)
        last_error: ProviderExecutionError | None = None

        async def _execute(client: httpx.AsyncClient) -> T:
            nonlocal use_json_schema, last_error

            for attempt in range(1, max_attempts + 1):
                payload = self._build_payload(
                    prompt=prompt,
                    json_schema=json_schema,
                    use_json_schema=use_json_schema,
                )
                try:
                    response = await client.post(endpoint, headers=headers, json=payload)
                except httpx.TimeoutException as exc:
                    last_error = ProviderExecutionError(
                        "AI service request timed out. Please try again.",
                        status_code=504,
                    )
                    logger.warning(
                        "OpenRouter timeout on attempt %d/%d: %s",
                        attempt,
                        max_attempts,
                        type(exc).__name__,
                    )
                    if attempt < max_attempts:
                        continue
                    raise last_error from exc
                except httpx.RequestError as exc:
                    last_error = ProviderExecutionError(
                        "Unable to reach OpenRouter AI service due to a network error.",
                        status_code=502,
                    )
                    logger.warning(
                        "OpenRouter network error on attempt %d/%d: %s",
                        attempt,
                        max_attempts,
                        type(exc).__name__,
                    )
                    if attempt < max_attempts:
                        continue
                    raise last_error from exc

                if response.status_code != 200:
                    if (
                        response.status_code == 400
                        and use_json_schema
                        and self._is_schema_unsupported_error(response)
                    ):
                        logger.info(
                            "Model '%s' rejected json_schema; falling back to json_object mode.",
                            self.model_name,
                        )
                        use_json_schema = False
                        if attempt < max_attempts:
                            continue

                    err = self._map_http_error(response.status_code)
                    if response.status_code in _NON_RETRYABLE_STATUS_CODES:
                        raise err
                    last_error = err
                    if response.status_code in _RETRYABLE_STATUS_CODES and attempt < max_attempts:
                        logger.warning(
                            "Transient OpenRouter HTTP %d on attempt %d/%d.",
                            response.status_code,
                            attempt,
                            max_attempts,
                        )
                        continue
                    raise err

                try:
                    return parser(response.json())
                except ProviderExecutionError as exc:
                    last_error = exc
                    logger.warning(
                        "Malformed OpenRouter response on attempt %d/%d: %s",
                        attempt,
                        max_attempts,
                        exc,
                    )
                    if attempt < max_attempts:
                        continue
                    raise

            raise last_error or ProviderExecutionError("OpenRouter request failed.")

        if self._external_client is not None:
            return await _execute(self._external_client)

        async with httpx.AsyncClient(timeout=self.settings.openrouter_timeout) as client:
            return await _execute(client)

    def _build_payload(
        self,
        *,
        prompt: PromptMessages,
        json_schema: dict[str, Any],
        use_json_schema: bool,
    ) -> dict[str, Any]:
        response_format: dict[str, Any] = (
            {"type": "json_schema", "json_schema": json_schema}
            if use_json_schema
            else {"type": "json_object"}
        )

        return {
            "model": self.model_name,
            "temperature": 0.2,
            "messages": [
                {"role": "system", "content": prompt.system},
                {"role": "user", "content": prompt.user},
            ],
            "response_format": response_format,
        }

    @staticmethod
    def _is_schema_unsupported_error(response: httpx.Response) -> bool:
        body = response.text.lower()
        return "json_schema" in body or "response_format" in body or "structured" in body

    @staticmethod
    def _map_http_error(status_code: int) -> ProviderExecutionError:
        mapping: dict[int, tuple[str, int]] = {
            401: ("OpenRouter authentication failed. Check your API key.", 502),
            402: ("OpenRouter account has insufficient credits.", 502),
            403: ("OpenRouter access denied due to API key or account restrictions.", 502),
            404: ("Configured OpenRouter model or endpoint was not found.", 502),
            408: ("OpenRouter request timed out.", 504),
            429: ("OpenRouter rate limit exceeded. Please try again shortly.", 429),
            500: ("OpenRouter upstream server error.", 502),
            502: ("OpenRouter bad gateway error.", 502),
            503: ("OpenRouter service is temporarily unavailable.", 503),
        }
        message, mapped_status = mapping.get(
            status_code,
            (f"OpenRouter returned an unexpected error (HTTP {status_code}).", 502),
        )
        return ProviderExecutionError(message, status_code=mapped_status)

    def _extract_json_object_and_meta(
        self, data: dict[str, Any]
    ) -> tuple[dict[str, Any], str, UsageMetadata | None]:
        choices = data.get("choices")
        if not isinstance(choices, list) or not choices:
            raise ProviderExecutionError("AI provider returned no choices.")

        message = choices[0].get("message") if isinstance(choices[0], dict) else None
        raw_content = message.get("content") if isinstance(message, dict) else None
        if not isinstance(raw_content, str) or not raw_content.strip():
            raise ProviderExecutionError("AI provider returned empty message content.")

        cleaned_json = self._strip_markdown_fences(raw_content)
        try:
            parsed = json.loads(cleaned_json)
        except json.JSONDecodeError as exc:
            raise ProviderExecutionError("AI provider returned invalid JSON.") from exc

        if not isinstance(parsed, dict):
            raise ProviderExecutionError("AI provider JSON root must be an object.")

        usage_raw = data.get("usage")
        usage: UsageMetadata | None = None
        if isinstance(usage_raw, dict) or data.get("id"):
            usage_dict = usage_raw if isinstance(usage_raw, dict) else {}
            cost_val = usage_dict.get("cost")
            usage = UsageMetadata(
                generation_id=data.get("id") if isinstance(data.get("id"), str) else None,
                prompt_tokens=usage_dict.get("prompt_tokens"),
                completion_tokens=usage_dict.get("completion_tokens"),
                total_tokens=usage_dict.get("total_tokens"),
                cost=float(cost_val) if isinstance(cost_val, (int, float)) else None,
            )

        actual_model = data.get("model")
        model_used = (
            actual_model
            if isinstance(actual_model, str) and actual_model.strip()
            else self.settings.openrouter_model
        )

        return parsed, model_used, usage

    def _parse_batch_response(self, data: dict[str, Any]) -> ProviderBatchResult:
        parsed, model_used, usage = self._extract_json_object_and_meta(data)

        grammar_only = parsed.get("grammar_only")
        if not isinstance(grammar_only, str) or not grammar_only.strip():
            raise ProviderExecutionError("AI response is missing 'grammar_only'.")

        raw_tones = parsed.get("tone_results")
        if not isinstance(raw_tones, list):
            raise ProviderExecutionError("AI response is missing 'tone_results' array.")

        tone_results: list[ToneRewriteResult] = []
        for entry in raw_tones:
            if not isinstance(entry, dict):
                raise ProviderExecutionError("Invalid item in 'tone_results'.")
            tone_key = entry.get("tone")
            corrected = entry.get("corrected_text")
            if not isinstance(tone_key, str) or not isinstance(corrected, str):
                raise ProviderExecutionError("Invalid tone entry fields in AI response.")
            try:
                tone_enum = ToneOption(tone_key)
            except ValueError as exc:
                raise ProviderExecutionError(
                    f"AI returned unknown tone '{tone_key}'."
                ) from exc

            meta = TONE_METADATA[tone_enum]
            tone_results.append(
                ToneRewriteResult(
                    tone=tone_enum,
                    label=meta["label"],
                    description=meta["description"],
                    corrected_text=corrected.strip(),
                )
            )

        return ProviderBatchResult(
            grammar_only=grammar_only.strip(),
            tone_results=tone_results,
            model_used=model_used,
            is_mock=False,
            usage=usage,
        )

    def _parse_transformation_response(self, data: dict[str, Any]) -> ProviderTransformResult:
        parsed, model_used, usage = self._extract_json_object_and_meta(data)

        raw_results = parsed.get("results")
        if not isinstance(raw_results, list):
            raise ProviderExecutionError("AI response is missing 'results' array.")

        items: list[TransformationItem] = []
        for idx, entry in enumerate(raw_results, start=1):
            if not isinstance(entry, dict):
                raise ProviderExecutionError("Invalid item in transformation 'results'.")
            item_text = entry.get("text")
            if not isinstance(item_text, str):
                raise ProviderExecutionError("Invalid 'text' field in transformation result.")
            raw_id = entry.get("id")
            item_id = str(raw_id).strip() if raw_id is not None and str(raw_id).strip() else str(idx)
            items.append(TransformationItem(id=item_id, text=item_text.strip()))

        return ProviderTransformResult(
            results=items,
            model_used=model_used,
            is_mock=False,
            usage=usage,
        )

    def _parse_explanation_response(self, data: dict[str, Any]) -> ProviderExplanationResult:
        parsed, model_used, usage = self._extract_json_object_and_meta(data)

        raw_explanations = parsed.get("explanations")
        if not isinstance(raw_explanations, list):
            raise ProviderExecutionError("AI response is missing 'explanations' array.")

        items: list[ExplanationItem] = []
        for entry in raw_explanations:
            if not isinstance(entry, dict):
                raise ProviderExecutionError("Invalid item in 'explanations' array.")
            original = entry.get("original")
            corrected = entry.get("corrected")
            category = entry.get("category")
            explanation = entry.get("explanation")
            rule = entry.get("rule")

            if (
                not isinstance(original, str)
                or not isinstance(corrected, str)
                or not isinstance(category, str)
                or not isinstance(explanation, str)
            ):
                raise ProviderExecutionError("Missing required fields in explanation item.")

            if rule is not None and not isinstance(rule, str):
                raise ProviderExecutionError("Invalid 'rule' field in explanation item.")

            items.append(
                ExplanationItem(
                    original=original.strip(),
                    corrected=corrected.strip(),
                    category=category.strip(),
                    explanation=explanation.strip(),
                    rule=rule.strip() if isinstance(rule, str) and rule.strip() else None,
                )
            )

        return ProviderExplanationResult(
            explanations=items,
            model_used=model_used,
            is_mock=False,
            usage=usage,
        )

    def _parse_email_response(self, data: dict[str, Any]) -> ProviderEmailResult:
        parsed, model_used, usage = self._extract_json_object_and_meta(data)

        subject = parsed.get("subject")
        body = parsed.get("body")
        if not isinstance(subject, str) or not subject.strip():
            raise ProviderExecutionError("AI response is missing a valid email 'subject'.")
        if not isinstance(body, str) or not body.strip():
            raise ProviderExecutionError("AI response is missing a valid email 'body'.")

        return ProviderEmailResult(
            subject=subject.strip(),
            body=body.strip(),
            model_used=model_used,
            is_mock=False,
            usage=usage,
        )

    def _parse_translation_response(self, data: dict[str, Any]) -> ProviderTranslationResult:
        parsed, model_used, usage = self._extract_json_object_and_meta(data)

        detected = parsed.get("detected_source_language")
        translated = parsed.get("translated_text")
        if not isinstance(detected, str) or not detected.strip():
            raise ProviderExecutionError(
                "AI response is missing a valid 'detected_source_language'."
            )
        if not isinstance(translated, str) or not translated.strip():
            raise ProviderExecutionError(
                "AI response is missing a valid 'translated_text'."
            )

        return ProviderTranslationResult(
            detected_source_language=detected.strip(),
            translated_text=translated.strip(),
            model_used=model_used,
            is_mock=False,
            usage=usage,
        )

    def _parse_smart_reply_response(self, data: dict[str, Any]) -> ProviderSmartReplyResult:
        parsed, model_used, usage = self._extract_json_object_and_meta(data)

        reply = parsed.get("reply")
        needs_clarification = parsed.get("needs_clarification")
        clarification_note = parsed.get("clarification_note")

        if not isinstance(reply, str) or not reply.strip():
            raise ProviderExecutionError("AI response is missing a valid 'reply'.")
        if not isinstance(needs_clarification, bool):
            raise ProviderExecutionError(
                "AI response is missing a valid boolean 'needs_clarification'."
            )
        if clarification_note is not None and not isinstance(clarification_note, str):
            raise ProviderExecutionError("Invalid 'clarification_note' field in smart reply.")

        cleaned_note = (
            clarification_note.strip()
            if isinstance(clarification_note, str) and clarification_note.strip()
            else None
        )
        if not needs_clarification:
            cleaned_note = None

        return ProviderSmartReplyResult(
            reply=reply.strip(),
            needs_clarification=needs_clarification,
            clarification_note=cleaned_note,
            model_used=model_used,
            is_mock=False,
            usage=usage,
        )

    def _parse_tone_analysis_response(
        self,
        data: dict[str, Any],
        *,
        original_text: str,
    ) -> ToneAnalysisResponse:
        parsed, model_used, usage = self._extract_json_object_and_meta(data)
        payload = dict(parsed)
        payload["original_text"] = original_text
        payload["model_used"] = model_used
        payload["is_mock"] = False
        payload["usage"] = usage.model_dump() if usage is not None else None

        try:
            return ToneAnalysisResponse.model_validate(payload)
        except ValidationError as exc:
            raise ProviderExecutionError(
                f"AI response failed tone analysis schema validation: {exc.errors()[0]['msg']}"
            ) from exc

    @staticmethod
    def _strip_markdown_fences(content: str) -> str:
        stripped = content.strip()
        match = re.match(r"^```(?:json)?\s*\n?(.*?)\n?```$", stripped, flags=re.DOTALL)
        return match.group(1).strip() if match else stripped
