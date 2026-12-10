import re
from dataclasses import dataclass
from app.core.config import get_settings
from app.schemas.correction import TONE_ORDER, CorrectionRequest, ToneOption


class InputValidationError(ValueError):
    """Raised when input text fails Stage 1 validation."""


@dataclass(frozen=True)
class ValidatedInput:
    """Result of Stage 1 input validation and whitespace normalization."""

    original_text: str
    normalized_text: str
    selected_tones: list[ToneOption]


class ValidationService:
    """Stage 1: Validates input text, preserves paragraph breaks, and normalizes tones."""

    def __init__(self, max_length: int | None = None) -> None:
        self.max_length = max_length or get_settings().max_input_length

    def validate(self, request: CorrectionRequest) -> ValidatedInput:
        raw_text = request.text
        if not raw_text or not raw_text.strip():
            raise InputValidationError("Input text cannot be empty or whitespace only.")

        if len(raw_text) > self.max_length:
            raise InputValidationError(
                f"Input text exceeds the maximum limit of {self.max_length} characters."
            )

        normalized_text = self.normalize_text(raw_text)
        selected_set = set(request.tones)
        ordered_tones = [tone for tone in TONE_ORDER if tone in selected_set]

        return ValidatedInput(
            original_text=raw_text.strip(),
            normalized_text=normalized_text,
            selected_tones=ordered_tones,
        )

    @staticmethod
    def normalize_text(text: str) -> str:
        """Preserve meaningful paragraph breaks while cleaning unusual horizontal whitespace."""
        unified_newlines = text.replace("\r\n", "\n").replace("\r", "\n")
        paragraphs = re.split(r"\n{2,}", unified_newlines.strip())
        cleaned_paragraphs: list[str] = []

        for paragraph in paragraphs:
            lines = [re.sub(r"[ \t\f\v]+", " ", line).strip() for line in paragraph.split("\n")]
            joined = " ".join(line for line in lines if line)
            if joined:
                cleaned_paragraphs.append(joined)

        return "\n\n".join(cleaned_paragraphs)
