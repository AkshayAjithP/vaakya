from pydantic import BaseModel, Field, field_validator
from app.schemas.correction import UsageMetadata

EXPLANATION_CATEGORIES: tuple[str, ...] = (
    "Grammar",
    "Spelling",
    "Punctuation",
    "Word Choice",
    "Sentence Structure",
    "Clarity",
    "Capitalization",
    "Article Usage",
    "Preposition Usage",
)


class ExplanationRequest(BaseModel):
    """Request payload for explaining grammar corrections."""

    original_text: str = Field(
        ...,
        min_length=1,
        max_length=5000,
        description="Original text before grammar correction.",
    )
    corrected_text: str = Field(
        ...,
        min_length=1,
        max_length=5000,
        description="Grammar-corrected text to compare against original_text.",
    )

    @field_validator("original_text", "corrected_text")
    @classmethod
    def validate_non_empty_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Text fields cannot be empty or whitespace only.")
        return value


class ExplanationItem(BaseModel):
    """Single grammar/writing correction explanation."""

    original: str
    corrected: str
    category: str
    explanation: str
    rule: str | None = None


class ExplanationResponse(BaseModel):
    """Structured response containing explanations for grammar corrections."""

    original_text: str
    corrected_text: str
    explanations: list[ExplanationItem]
    model_used: str = "mock"
    is_mock: bool = True
    usage: UsageMetadata | None = None
