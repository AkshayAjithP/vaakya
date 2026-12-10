from enum import Enum
from pydantic import BaseModel, Field, field_validator


class ToneOption(str, Enum):
    """Selectable writing tones for Akshara Spudatha."""

    NATURAL = "natural"
    SIMPLE = "simple"
    POLITE = "polite"
    PROFESSIONAL = "professional"
    FORMAL = "formal"
    CASUAL = "casual"
    CONCISE = "concise"
    FRIENDLY = "friendly"


TONE_ORDER: tuple[ToneOption, ...] = (
    ToneOption.NATURAL,
    ToneOption.SIMPLE,
    ToneOption.POLITE,
    ToneOption.PROFESSIONAL,
    ToneOption.FORMAL,
    ToneOption.CASUAL,
    ToneOption.CONCISE,
    ToneOption.FRIENDLY,
)


TONE_METADATA: dict[ToneOption, dict[str, str]] = {
    ToneOption.NATURAL: {
        "label": "Natural",
        "description": "Human-like everyday communication",
    },
    ToneOption.SIMPLE: {
        "label": "Simple",
        "description": "Clear and easy-to-understand language",
    },
    ToneOption.POLITE: {
        "label": "Polite",
        "description": "Respectful and considerate communication",
    },
    ToneOption.PROFESSIONAL: {
        "label": "Professional",
        "description": "Workplace and business communication",
    },
    ToneOption.FORMAL: {
        "label": "Formal",
        "description": "Official and formal communication",
    },
    ToneOption.CASUAL: {
        "label": "Casual",
        "description": "Friendly and relaxed communication",
    },
    ToneOption.CONCISE: {
        "label": "Concise",
        "description": "Short and direct communication",
    },
    ToneOption.FRIENDLY: {
        "label": "Friendly",
        "description": "Warm and approachable communication",
    },
}


class CorrectionRequest(BaseModel):
    """Request payload for grammar correction and tone-based rewriting."""

    text: str = Field(
        ...,
        min_length=1,
        max_length=5000,
        description="Input text to correct and rewrite.",
    )
    tones: list[ToneOption] = Field(
        default_factory=list,
        description="Optional list of writing tones to generate alongside Grammar Only.",
    )

    @field_validator("text")
    @classmethod
    def validate_non_empty_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Input text cannot be empty or whitespace only.")
        return value

    @field_validator("tones")
    @classmethod
    def deduplicate_tones(cls, value: list[ToneOption]) -> list[ToneOption]:
        selected = set(value)
        return [tone for tone in TONE_ORDER if tone in selected]


class ToneRewriteResult(BaseModel):
    """Single tone rewrite output."""

    tone: ToneOption
    label: str
    description: str
    corrected_text: str


class UsageMetadata(BaseModel):
    """Provider usage and cost metadata when reported by OpenRouter."""

    generation_id: str | None = None
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None
    cost: float | None = None


class CorrectionResponse(BaseModel):
    """Structured response containing Grammar Only and selected tone rewrites."""

    original_text: str
    grammar_only: str
    tone_results: list[ToneRewriteResult]
    model_used: str = "mock"
    is_mock: bool = True
    usage: UsageMetadata | None = None


class HealthResponse(BaseModel):
    """API health check response."""

    status: str
    app_name: str
    version: str
    mode: str
