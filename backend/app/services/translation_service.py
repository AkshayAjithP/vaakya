from fastapi import Depends
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.core.config import get_settings
from app.db.models import User
from app.db.session import get_db
from app.prompts.translation import build_translation_prompt
from app.providers import BaseCorrectionProvider, ProviderExecutionError
from app.schemas.correction import CorrectionRequest
from app.schemas.translation import (
    TargetLanguage,
    TranslationRequest,
    TranslationResponse,
)
from app.services.correction_service import resolve_user_provider
from app.services.response_service import ResponseValidationError
from app.services.validation_service import ValidationService


class TranslationService:
    """Orchestrates input validation, translation/Manglish prompt execution, and output validation."""

    def __init__(
        self,
        provider: BaseCorrectionProvider,
        validation_service: ValidationService | None = None,
    ) -> None:
        self.provider = provider
        self.validation_service = validation_service or ValidationService()

    async def translate(self, request: TranslationRequest) -> TranslationResponse:
        validated = self.validation_service.validate(
            CorrectionRequest(text=request.text, tones=[])
        )
        prompt = build_translation_prompt(
            validated.normalized_text,
            request.target_language,
        )

        try:
            raw_result = await self.provider.generate_translation(
                validated.normalized_text,
                request.target_language,
                prompt,
            )
        except ProviderExecutionError:
            raise
        except Exception as exc:
            raise ProviderExecutionError(f"Translation failed: {exc}") from exc

        translated = raw_result.translated_text.strip()
        detected = raw_result.detected_source_language.strip()
        if not translated or not detected:
            raise ResponseValidationError(
                "Translation output must include both detected_source_language and translated_text."
            )

        if request.target_language == TargetLanguage.MANGLISH and any(
            "\u0d00" <= ch <= "\u0d7f" for ch in translated
        ):
            raise ResponseValidationError(
                "Manglish output must use Roman/English characters, not Malayalam script."
            )

        return TranslationResponse(
            original_text=validated.original_text,
            detected_source_language=detected,
            target_language=request.target_language,
            translated_text=translated,
            model_used=raw_result.model_used,
            is_mock=raw_result.is_mock,
            usage=raw_result.usage,
        )


def get_translation_service(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TranslationService:
    """Dependency provider for TranslationService."""
    settings = get_settings()
    provider = resolve_user_provider(settings, db, current_user)
    return TranslationService(provider=provider)
