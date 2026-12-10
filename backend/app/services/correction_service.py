from app.core.config import Settings, get_settings
from app.prompts import build_batch_correction_prompt
from app.providers import (
    BaseCorrectionProvider,
    MockCorrectionProvider,
    OpenRouterProvider,
    ProviderExecutionError,
)
from app.schemas.correction import CorrectionRequest, CorrectionResponse
from app.services.response_service import ResponseService
from app.services.validation_service import ValidationService


class ConfigurationError(RuntimeError):
    """Raised when application configuration is invalid for the selected mode."""


class CorrectionEngine:
    """Orchestrates input validation, single-request batch generation, and response validation."""

    def __init__(
        self,
        provider: BaseCorrectionProvider,
        validation_service: ValidationService | None = None,
        response_service: ResponseService | None = None,
    ) -> None:
        self.provider = provider
        self.validation_service = validation_service or ValidationService()
        self.response_service = response_service or ResponseService()

    async def process(self, request: CorrectionRequest) -> CorrectionResponse:
        # Stage 1: Input Validation & normalization
        validated = self.validation_service.validate(request)

        # Stage 2 & 3: Single-request batch prompt + provider call
        prompt = build_batch_correction_prompt(
            validated.normalized_text,
            validated.selected_tones,
        )
        try:
            batch_result = await self.provider.generate_batch(
                validated.normalized_text,
                validated.selected_tones,
                prompt,
            )
        except ProviderExecutionError:
            raise
        except Exception as exc:
            raise ProviderExecutionError(f"Correction processing failed: {exc}") from exc

        # Stage 4: Response Validation & deterministic ordering
        return self.response_service.validate_and_build(
            original_text=validated.original_text,
            grammar_only=batch_result.grammar_only,
            tone_results=batch_result.tone_results,
            requested_tones=validated.selected_tones,
            model_used=batch_result.model_used,
            is_mock=batch_result.is_mock,
            usage=batch_result.usage,
        )


def build_provider(settings: Settings) -> BaseCorrectionProvider:
    """Select correction provider based on configuration."""
    if settings.use_mock_ai:
        return MockCorrectionProvider()
    try:
        return OpenRouterProvider(settings=settings)
    except ValueError as exc:
        raise ConfigurationError(str(exc)) from exc


def get_correction_engine() -> CorrectionEngine:
    """Dependency provider for the CorrectionEngine."""
    settings = get_settings()
    provider = build_provider(settings)
    return CorrectionEngine(provider=provider)
