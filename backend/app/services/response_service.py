from app.schemas.correction import (
    TONE_ORDER,
    CorrectionResponse,
    ToneOption,
    ToneRewriteResult,
    UsageMetadata,
)


class ResponseValidationError(RuntimeError):
    """Raised when a provider returns an invalid, missing, or duplicate response."""


class ResponseService:
    """Stage 4: Validates and orders CorrectionResponse before returning to API callers."""

    def validate_and_build(
        self,
        *,
        original_text: str,
        grammar_only: str,
        tone_results: list[ToneRewriteResult],
        requested_tones: list[ToneOption],
        model_used: str,
        is_mock: bool,
        usage: UsageMetadata | None = None,
    ) -> CorrectionResponse:
        cleaned_grammar = grammar_only.strip()
        if not cleaned_grammar:
            raise ResponseValidationError("Grammar-only output cannot be empty.")

        requested_set = set(requested_tones)
        results_by_tone: dict[ToneOption, ToneRewriteResult] = {}

        for item in tone_results:
            if item.tone not in requested_set:
                raise ResponseValidationError(
                    f"Unexpected unselected tone '{item.tone.value}' in provider output."
                )
            if item.tone in results_by_tone:
                raise ResponseValidationError(
                    f"Duplicate tone result '{item.tone.value}' in provider output."
                )
            if not item.corrected_text.strip():
                raise ResponseValidationError(
                    f"Empty corrected_text for tone '{item.tone.value}'."
                )
            results_by_tone[item.tone] = item

        missing_tones = [tone.value for tone in requested_tones if tone not in results_by_tone]
        if missing_tones:
            raise ResponseValidationError(
                f"Missing tone results for: {', '.join(missing_tones)}."
            )

        ordered_results = [results_by_tone[tone] for tone in TONE_ORDER if tone in results_by_tone]

        return CorrectionResponse(
            original_text=original_text,
            grammar_only=cleaned_grammar,
            tone_results=ordered_results,
            model_used=model_used,
            is_mock=is_mock,
            usage=usage,
        )
