from enum import Enum
from pydantic import BaseModel, Field, field_validator, model_validator
from app.schemas.correction import UsageMetadata

MAX_INSTRUCTIONS_LENGTH = 1000


class TransformationOperation(str, Enum):
    """Supported Phase 4 advanced text transformation operations."""

    REPHRASE = "rephrase"
    SHORTEN = "shorten"
    EXPAND = "expand"
    IMPROVE_CLARITY = "improve_clarity"
    CUSTOM = "custom"


OPERATION_EXPECTED_COUNT: dict[TransformationOperation, int] = {
    TransformationOperation.REPHRASE: 3,
    TransformationOperation.SHORTEN: 3,
    TransformationOperation.EXPAND: 2,
    TransformationOperation.IMPROVE_CLARITY: 3,
    TransformationOperation.CUSTOM: 3,
}


class TransformationRequest(BaseModel):
    """Request payload for advanced text transformation."""

    text: str = Field(
        ...,
        min_length=1,
        max_length=5000,
        description="Input text to transform.",
    )
    operation: TransformationOperation = Field(
        ...,
        description="Transformation operation: rephrase, shorten, expand, improve_clarity, or custom.",
    )
    instructions: str | None = Field(
        default=None,
        max_length=MAX_INSTRUCTIONS_LENGTH,
        description="Required when operation is 'custom'. Describes how to rewrite the text.",
    )

    @field_validator("text")
    @classmethod
    def validate_non_empty_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Input text cannot be empty or whitespace only.")
        return value

    @field_validator("instructions")
    @classmethod
    def normalize_instructions(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Custom instructions cannot be empty or whitespace only.")
        return cleaned

    @model_validator(mode="after")
    def validate_custom_instructions_required(self) -> "TransformationRequest":
        if self.operation == TransformationOperation.CUSTOM and not self.instructions:
            raise ValueError("Custom instructions are required when operation is 'custom'.")
        return self


class TransformationItem(BaseModel):
    """Single transformation alternative."""

    id: str
    text: str


class TransformationResponse(BaseModel):
    """Structured response for advanced text transformation operations."""

    original_text: str
    operation: TransformationOperation
    results: list[TransformationItem]
    model_used: str = "mock"
    is_mock: bool = True
    usage: UsageMetadata | None = None
