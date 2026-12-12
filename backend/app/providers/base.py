from abc import ABC, abstractmethod
from dataclasses import dataclass
from app.prompts import PromptMessages
from app.schemas.correction import ToneOption, ToneRewriteResult, UsageMetadata
from app.schemas.email import EmailTone
from app.schemas.explanations import ExplanationItem
from app.schemas.smart_reply import ReplyTone
from app.schemas.tone_analysis import ToneAnalysisResponse
from app.schemas.transformations import TransformationItem, TransformationOperation
from app.schemas.translation import TargetLanguage


class ProviderExecutionError(RuntimeError):
    """Raised when an AI or mock provider fails during processing."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


@dataclass(frozen=True)
class ProviderBatchResult:
    """Single-request batch output returned by a correction provider."""

    grammar_only: str
    tone_results: list[ToneRewriteResult]
    model_used: str
    is_mock: bool
    usage: UsageMetadata | None = None


@dataclass(frozen=True)
class ProviderSmartReplyResult:
    """Single-request smart reply generation output returned by a provider."""

    reply: str
    needs_clarification: bool
    clarification_note: str | None
    model_used: str
    is_mock: bool
    usage: UsageMetadata | None = None


@dataclass(frozen=True)
class ProviderTransformResult:
    """Single-request transformation output returned by a provider."""

    results: list[TransformationItem]
    model_used: str
    is_mock: bool
    usage: UsageMetadata | None = None


@dataclass(frozen=True)
class ProviderSmartReplyResult:
    """Single-request smart reply generation output returned by a provider."""

    reply: str
    needs_clarification: bool
    clarification_note: str | None
    model_used: str
    is_mock: bool
    usage: UsageMetadata | None = None


@dataclass(frozen=True)
class ProviderExplanationResult:
    """Single-request explanation output returned by a provider."""

    explanations: list[ExplanationItem]
    model_used: str
    is_mock: bool
    usage: UsageMetadata | None = None


@dataclass(frozen=True)
class ProviderSmartReplyResult:
    """Single-request smart reply generation output returned by a provider."""

    reply: str
    needs_clarification: bool
    clarification_note: str | None
    model_used: str
    is_mock: bool
    usage: UsageMetadata | None = None


@dataclass(frozen=True)
class ProviderEmailResult:
    """Single-request email generation output returned by a provider."""

    subject: str
    body: str
    model_used: str
    is_mock: bool
    usage: UsageMetadata | None = None


@dataclass(frozen=True)
class ProviderSmartReplyResult:
    """Single-request smart reply generation output returned by a provider."""

    reply: str
    needs_clarification: bool
    clarification_note: str | None
    model_used: str
    is_mock: bool
    usage: UsageMetadata | None = None


@dataclass(frozen=True)
class ProviderTranslationResult:
    """Single-request translation output returned by a provider."""

    detected_source_language: str
    translated_text: str
    model_used: str
    is_mock: bool
    usage: UsageMetadata | None = None


@dataclass(frozen=True)
class ProviderSmartReplyResult:
    """Single-request smart reply generation output returned by a provider."""

    reply: str
    needs_clarification: bool
    clarification_note: str | None
    model_used: str
    is_mock: bool
    usage: UsageMetadata | None = None


class BaseCorrectionProvider(ABC):
    """Abstract provider interface for Mock and OpenRouter providers."""

    model_name: str = "mock"
    is_mock: bool = True

    @abstractmethod
    async def generate_batch(
        self,
        original_text: str,
        selected_tones: list[ToneOption],
        prompt: PromptMessages,
    ) -> ProviderBatchResult:
        """Generate grammar_only and all requested tone rewrites in a single operation."""

    @abstractmethod
    async def generate_transformation(
        self,
        original_text: str,
        operation: TransformationOperation,
        prompt: PromptMessages,
    ) -> ProviderTransformResult:
        """Generate transformation alternatives (rephrase/shorten/expand) in a single operation."""

    @abstractmethod
    async def generate_explanations(
        self,
        original_text: str,
        corrected_text: str,
        prompt: PromptMessages,
    ) -> ProviderExplanationResult:
        """Generate structured explanations for corrections between original and corrected text."""

    @abstractmethod
    async def generate_email(
        self,
        topic: str,
        key_points: str,
        tone: EmailTone,
        prompt: PromptMessages,
    ) -> ProviderEmailResult:
        """Generate a complete email (subject + body) from rough notes in a single operation."""

    @abstractmethod
    async def generate_translation(
        self,
        text: str,
        target_language: TargetLanguage,
        prompt: PromptMessages,
    ) -> ProviderTranslationResult:
        """Translate text (or transliterate to Manglish) in a single operation."""

    @abstractmethod
    async def generate_smart_reply(
        self,
        incoming_message: str,
        intended_reply: str | None,
        key_points: list[str],
        tone: ReplyTone,
        prompt: PromptMessages,
    ) -> ProviderSmartReplyResult:
        """Generate a contextual reply from incoming message, intention, and key points."""

    @abstractmethod
    async def analyze_tone(
        self,
        text: str,
        context: str | None,
        prompt: PromptMessages,
    ) -> ToneAnalysisResponse:
        """Analyze tone, emotional signals, quality, and recipient perception."""
