from fastapi import Depends
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.core.config import get_settings
from app.db.models import User
from app.db.session import get_db
from app.prompts.email import build_email_prompt
from app.providers import BaseCorrectionProvider, ProviderExecutionError
from app.schemas.email import EmailGenerateRequest, EmailGenerateResponse
from app.services.correction_service import resolve_user_provider
from app.services.response_service import ResponseValidationError
from app.services.validation_service import ValidationService


class EmailService:
    """Orchestrates input validation, email prompt execution, and output validation."""

    def __init__(
        self,
        provider: BaseCorrectionProvider,
        validation_service: ValidationService | None = None,
    ) -> None:
        self.provider = provider
        self.validation_service = validation_service or ValidationService()

    async def generate(self, request: EmailGenerateRequest) -> EmailGenerateResponse:
        normalized_topic = self.validation_service.normalize_text(request.topic)
        normalized_points = self.validation_service.normalize_text(request.key_points)
        prompt = build_email_prompt(normalized_topic, normalized_points, request.tone)

        try:
            raw_result = await self.provider.generate_email(
                normalized_topic,
                normalized_points,
                request.tone,
                prompt,
            )
        except ProviderExecutionError:
            raise
        except Exception as exc:
            raise ProviderExecutionError(f"Email generation failed: {exc}") from exc

        subject = raw_result.subject.strip()
        body = raw_result.body.strip()
        if not subject or not body:
            raise ResponseValidationError(
                "Generated email must contain both a non-empty subject and body."
            )

        return EmailGenerateResponse(
            subject=subject,
            body=body,
            tone=request.tone,
            model_used=raw_result.model_used,
            is_mock=raw_result.is_mock,
            usage=raw_result.usage,
        )


def get_email_service(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EmailService:
    """Dependency provider for EmailService."""
    settings = get_settings()
    provider = resolve_user_provider(settings, db, current_user)
    return EmailService(provider=provider)
