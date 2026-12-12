from enum import Enum
from pydantic import BaseModel, Field, field_validator
from app.schemas.correction import UsageMetadata
from app.services.validation_service import ValidationService

MAX_TONE_ANALYSIS_TEXT_CHARS = 5000
MAX_TONE_ANALYSIS_CONTEXT_CHARS = 300
MAX_SECONDARY_TONES = 3
MAX_EMOTIONAL_SIGNALS = 5
MAX_EVIDENCE_PHRASES = 8
MAX_IMPROVEMENT_SUGGESTIONS = 5
MAX_POTENTIAL_RISKS = 5


class ToneLabel(str, Enum):
    """Supported primary and secondary communication tone labels."""

    PROFESSIONAL = "professional"
    FORMAL = "formal"
    CASUAL = "casual"
    FRIENDLY = "friendly"
    DIPLOMATIC = "diplomatic"
    ASSERTIVE = "assertive"
    PERSUASIVE = "persuasive"
    DIRECT = "direct"
    SARCASTIC = "sarcastic"
    NEUTRAL = "neutral"


class EmotionLabel(str, Enum):
    """Supported textual emotional signal labels."""

    FRUSTRATION = "frustration"
    HAPPINESS = "happiness"
    SADNESS = "sadness"
    DISAPPOINTMENT = "disappointment"
    EXCITEMENT = "excitement"
    CONCERN = "concern"
    ANGER = "anger"
    CONFIDENCE = "confidence"
    NEUTRAL = "neutral"


class ConfidenceLevel(str, Enum):
    """Confidence level for an inferred tone or emotional signal."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class IntensityLevel(str, Enum):
    """Strength of a textual emotional signal."""

    SUBTLE = "subtle"
    MODERATE = "moderate"
    STRONG = "strong"


class ContextSufficiency(str, Enum):
    """Whether the supplied text/context is sufficient for reliable interpretation."""

    SUFFICIENT = "sufficient"
    LIMITED = "limited"


class PolitenessLevel(str, Enum):
    """Politeness rating for communication quality."""

    LOW = "low"
    MODERATE = "moderate"
    HIGH = "high"


class ProfessionalismLevel(str, Enum):
    """Professionalism rating for communication quality."""

    LOW = "low"
    MODERATE = "moderate"
    HIGH = "high"


class AssertivenessLevel(str, Enum):
    """Assertiveness spectrum distinguishing passive, balanced, assertive, and aggressive."""

    PASSIVE = "passive"
    BALANCED = "balanced"
    ASSERTIVE = "assertive"
    AGGRESSIVE = "aggressive"


class ClarityLevel(str, Enum):
    """Clarity rating for communication quality."""

    UNCLEAR = "unclear"
    MODERATE = "moderate"
    CLEAR = "clear"


class ConcisenessLevel(str, Enum):
    """Conciseness rating for communication quality."""

    VERBOSE = "verbose"
    BALANCED = "balanced"
    CONCISE = "concise"


class ToneAnalysisRequest(BaseModel):
    """Request payload for analyzing tone, emotional signals, and recipient perception."""

    text: str = Field(
        ...,
        min_length=1,
        max_length=MAX_TONE_ANALYSIS_TEXT_CHARS,
        description="Written text to analyze (1 to 5,000 characters).",
    )
    context: str | None = Field(
        default=None,
        max_length=MAX_TONE_ANALYSIS_CONTEXT_CHARS,
        description="Optional audience or channel context (up to 300 characters).",
    )

    @field_validator("text")
    @classmethod
    def validate_text(cls, value: str) -> str:
        normalized = ValidationService.normalize_text(value)
        if not normalized:
            raise ValueError("Text cannot be empty or whitespace only.")
        return normalized

    @field_validator("context")
    @classmethod
    def validate_context(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = ValidationService.normalize_text(value)
        return normalized or None


class ToneAssessment(BaseModel):
    """Detected tone label with confidence level."""

    tone: ToneLabel
    confidence: ConfidenceLevel


class EmotionalSignalItem(BaseModel):
    """Perceived emotional signal grounded in textual evidence."""

    emotion: EmotionLabel
    intensity: IntensityLevel
    confidence: ConfidenceLevel
    evidence: str | None = None


class PolitenessAssessment(BaseModel):
    """Politeness rating and brief explanation."""

    level: PolitenessLevel
    note: str = Field(..., min_length=1)


class ProfessionalismAssessment(BaseModel):
    """Professionalism rating and brief explanation."""

    level: ProfessionalismLevel
    note: str = Field(..., min_length=1)


class AssertivenessAssessment(BaseModel):
    """Assertiveness rating and brief explanation."""

    level: AssertivenessLevel
    note: str = Field(..., min_length=1)


class ClarityAssessment(BaseModel):
    """Clarity rating and brief explanation."""

    level: ClarityLevel
    note: str = Field(..., min_length=1)


class ConcisenessAssessment(BaseModel):
    """Conciseness rating and brief explanation."""

    level: ConcisenessLevel
    note: str = Field(..., min_length=1)


class CommunicationQuality(BaseModel):
    """Structured communication quality assessments."""

    politeness: PolitenessAssessment
    professionalism: ProfessionalismAssessment
    assertiveness: AssertivenessAssessment
    clarity: ClarityAssessment
    conciseness: ConcisenessAssessment


class RecipientPerception(BaseModel):
    """How the intended recipient might reasonably interpret the message."""

    likely_interpretation: str = Field(..., min_length=1)
    potential_risks: list[str] = Field(default_factory=list, max_length=MAX_POTENTIAL_RISKS)
    context_sufficiency: ContextSufficiency
    uncertainty_note: str | None = None


class EvidencePhrase(BaseModel):
    """Exact phrase from the analyzed text and the signal it supports."""

    phrase: str = Field(..., min_length=1)
    signal: str = Field(..., min_length=1)
    explanation: str = Field(..., min_length=1)


class ToneAnalysisResponse(BaseModel):
    """Structured response for Tone & Emotion Analyzer."""

    original_text: str = Field(..., min_length=1)
    summary: str = Field(..., min_length=1)
    primary_tone: ToneAssessment
    secondary_tones: list[ToneAssessment] = Field(
        default_factory=list,
        max_length=MAX_SECONDARY_TONES,
    )
    emotional_signals: list[EmotionalSignalItem] = Field(
        default_factory=list,
        max_length=MAX_EMOTIONAL_SIGNALS,
    )
    communication_quality: CommunicationQuality
    recipient_perception: RecipientPerception
    evidence_phrases: list[EvidencePhrase] = Field(
        default_factory=list,
        max_length=MAX_EVIDENCE_PHRASES,
    )
    improvement_suggestions: list[str] = Field(
        default_factory=list,
        max_length=MAX_IMPROVEMENT_SUGGESTIONS,
    )
    suggested_alternative: str | None = None
    model_used: str = "mock"
    is_mock: bool = True
    usage: UsageMetadata | None = None
