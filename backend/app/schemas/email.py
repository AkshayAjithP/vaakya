from enum import Enum
from pydantic import BaseModel, Field, field_validator
from app.schemas.correction import UsageMetadata


class EmailTone(str, Enum):
    """Supported writing tones for the AI Email Writer."""

    PROFESSIONAL = "professional"
    FORMAL = "formal"
    FRIENDLY = "friendly"
    POLITE = "polite"
    CONCISE = "concise"


class EmailGenerateRequest(BaseModel):
    """Request payload for generating a polished email from rough notes."""

    topic: str = Field(
        ...,
        min_length=1,
        max_length=300,
        description="Initial email topic, subject, or purpose.",
    )
    key_points: str = Field(
        ...,
        min_length=1,
        max_length=3000,
        description="Rough words, bullet points, or unstructured notes.",
    )
    tone: EmailTone = Field(
        default=EmailTone.PROFESSIONAL,
        description="Desired email tone (default: professional).",
    )

    @field_validator("topic", "key_points")
    @classmethod
    def validate_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty or whitespace only.")
        return cleaned


class EmailGenerateResponse(BaseModel):
    """Structured response containing the generated subject and email body."""

    subject: str
    body: str
    tone: EmailTone
    model_used: str = "mock"
    is_mock: bool = True
    usage: UsageMetadata | None = None
