from fastapi import Depends
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.core.config import Settings, get_settings
from app.db.models import User
from app.db.session import get_db
from app.prompts import build_batch_correction_prompt
from app.providers import (
    BaseCorrectionProvider,
    MockCorrectionProvider,
    OpenRouterProvider,
    ProviderExecutionError,
)
from app.schemas.correction import CorrectionRequest, CorrectionResponse
from app.services.model_service import ModelConfigurationError, resolve_effective_model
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


def build_provider(
    settings: Settings,
    *,
    model_override: str | None = None,
) -> BaseCorrectionProvider:
    """Select correction provider based on configuration and resolved model."""
    if settings.use_mock_ai:
        return MockCorrectionProvider()
    try:
        return OpenRouterProvider(settings=settings, model_override=model_override)
    except ValueError as exc:
        raise ConfigurationError(str(exc)) from exc


def resolve_user_provider(
    settings: Settings,
    db: Session,
    current_user: User,
) -> BaseCorrectionProvider:
    """Resolve the effective server-side model for the user and build the AI provider."""
    try:
        resolved_model = resolve_effective_model(db, current_user)
    except ModelConfigurationError as exc:
        raise ConfigurationError(str(exc)) from exc
    return build_provider(settings, model_override=resolved_model)


def get_correction_engine(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CorrectionEngine:
    """Dependency provider for the CorrectionEngine."""
    settings = get_settings()
    provider = resolve_user_provider(settings, db, current_user)
    return CorrectionEngine(provider=provider)
