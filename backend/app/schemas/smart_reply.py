from enum import Enum
from pydantic import BaseModel, Field, field_validator, model_validator
from app.schemas.correction import UsageMetadata

MAX_KEY_POINTS_COUNT = 20
MAX_KEY_POINT_CHARS = 300
MAX_COMBINED_GUIDANCE_CHARS = 3000


class ReplyTone(str, Enum):
    """Supported writing tones for the Smart Reply Generator."""

    PROFESSIONAL = "professional"
    FORMAL = "formal"
    FRIENDLY = "friendly"
    POLITE = "polite"
    CASUAL = "casual"
    CONFIDENT = "confident"
    DIPLOMATIC = "diplomatic"
    CONCISE = "concise"


class SmartReplyRequest(BaseModel):
    """Request payload for generating a contextual reply."""

    incoming_message: str = Field(
        ...,
        min_length=1,
        max_length=5000,
        description="Original incoming message (email, chat, Slack, WhatsApp, etc.).",
    )
    intended_reply: str | None = Field(
        default=None,
        max_length=2000,
        description="Optional rough notes, draft, or intended response direction.",
    )
    key_points: list[str] = Field(
        default_factory=list,
        max_length=MAX_KEY_POINTS_COUNT,
        description="Ordered list of key points to include in the generated reply.",
    )
    tone: ReplyTone = Field(
        default=ReplyTone.PROFESSIONAL,
        description="Desired reply tone (default: professional).",
    )

    @field_validator("incoming_message")
    @classmethod
    def validate_incoming_message(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Incoming message cannot be empty or whitespace only.")
        return cleaned

    @field_validator("intended_reply")
    @classmethod
    def validate_intended_reply(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("key_points")
    @classmethod
    def validate_key_points(cls, points: list[str]) -> list[str]:
        cleaned_points: list[str] = []
        for point in points:
            cleaned = point.strip()
            if not cleaned:
                raise ValueError("Key points cannot contain empty or whitespace-only items.")
            if len(cleaned) > MAX_KEY_POINT_CHARS:
                raise ValueError(
                    f"Each key point must be at most {MAX_KEY_POINT_CHARS} characters."
                )
            cleaned_points.append(cleaned)
        return cleaned_points

    @model_validator(mode="after")
    def validate_guidance_presence_and_total_length(self) -> "SmartReplyRequest":
        if not self.intended_reply and not self.key_points:
            raise ValueError(
                "Please provide either your intended reply or at least one key point to include."
            )
        total_len = len(self.intended_reply or "") + sum(len(p) for p in self.key_points)
        if total_len > MAX_COMBINED_GUIDANCE_CHARS:
            raise ValueError(
                f"Combined intended reply and key points must not exceed {MAX_COMBINED_GUIDANCE_CHARS} characters."
            )
        return self


class SmartReplyResponse(BaseModel):
    """Structured response containing the generated reply and optional clarification info."""

    reply: str
    needs_clarification: bool = False
    clarification_note: str | None = None
    tone: ReplyTone
    model_used: str = "mock"
    is_mock: bool = True
    usage: UsageMetadata | None = None
