from fastapi import Depends
from pydantic import ValidationError
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.core.config import get_settings
from app.db.models import User
from app.db.session import get_db
from app.prompts.tone_analysis import build_tone_analysis_prompt
from app.providers import BaseCorrectionProvider, ProviderExecutionError
from app.schemas.tone_analysis import ToneAnalysisRequest, ToneAnalysisResponse
from app.services.correction_service import resolve_user_provider
from app.services.response_service import ResponseValidationError
from app.services.validation_service import InputValidationError, ValidationService


class ToneAnalysisService:
    """Orchestrates validation, prompt construction, and tone/emotion analysis."""

    def __init__(
        self,
        provider: BaseCorrectionProvider,
        validation_service: ValidationService | None = None,
    ) -> None:
        self.provider = provider
        self.validation_service = validation_service or ValidationService()

    async def analyze(self, request: ToneAnalysisRequest) -> ToneAnalysisResponse:
        normalized_text = self.validation_service.normalize_text(request.text)
        if not normalized_text:
            raise InputValidationError("Text cannot be empty or whitespace only.")

        normalized_context = (
            self.validation_service.normalize_text(request.context)
            if request.context
            else None
        )

        prompt = build_tone_analysis_prompt(
            text=normalized_text,
            context=normalized_context,
        )

        try:
            raw_result = await self.provider.analyze_tone(
                normalized_text,
                normalized_context,
                prompt,
            )
        except ProviderExecutionError:
            raise
        except Exception as exc:
            raise ProviderExecutionError(f"Tone analysis failed: {exc}") from exc

        try:
            validated = ToneAnalysisResponse.model_validate(
                {
                    **raw_result.model_dump(),
                    "original_text": normalized_text,
                }
            )
        except ValidationError as exc:
            raise ResponseValidationError(
                f"Tone analysis response validation failed: {exc.errors()[0]['msg']}"
            ) from exc

        return validated


def get_tone_analysis_service(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ToneAnalysisService:
    """Dependency provider for ToneAnalysisService."""
    settings = get_settings()
    provider = resolve_user_provider(settings, db, current_user)
    return ToneAnalysisService(provider=provider)
