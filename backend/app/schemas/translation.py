from enum import Enum
from pydantic import BaseModel, Field, field_validator
from app.schemas.correction import UsageMetadata


class TargetLanguage(str, Enum):
    """Supported target output languages/formats for Akshara Spudatha Translator."""

    ENGLISH = "english"
    MALAYALAM = "malayalam"
    HINDI = "hindi"
    MARATHI = "marathi"
    MANGLISH = "manglish"


class TranslationRequest(BaseModel):
    """Request payload for AI text translation and Manglish transliteration."""

    text: str = Field(
        ...,
        min_length=1,
        max_length=5000,
        description="Source text to translate (source language is auto-detected).",
    )
    target_language: TargetLanguage = Field(
        ...,
        description="Target language: english, malayalam, hindi, marathi, or manglish.",
    )

    @field_validator("text")
    @classmethod
    def validate_non_empty(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Input text cannot be empty or whitespace only.")
        return value


class TranslationResponse(BaseModel):
    """Structured response containing detected source language and translated output."""

    original_text: str
    detected_source_language: str
    target_language: TargetLanguage
    translated_text: str
    model_used: str = "mock"
    is_mock: bool = True
    usage: UsageMetadata | None = None
