from fastapi import Depends
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.core.config import get_settings
from app.db.models import User
from app.db.session import get_db
from app.prompts.smart_reply import build_smart_reply_prompt
from app.providers import BaseCorrectionProvider, ProviderExecutionError
from app.schemas.smart_reply import SmartReplyRequest, SmartReplyResponse
from app.services.correction_service import resolve_user_provider
from app.services.response_service import ResponseValidationError
from app.services.validation_service import InputValidationError, ValidationService


class SmartReplyService:
    """Orchestrates validation, prompt construction, and smart reply generation."""

    def __init__(
        self,
        provider: BaseCorrectionProvider,
        validation_service: ValidationService | None = None,
    ) -> None:
        self.provider = provider
        self.validation_service = validation_service or ValidationService()

    async def generate(self, request: SmartReplyRequest) -> SmartReplyResponse:
        normalized_incoming = self.validation_service.normalize_text(request.incoming_message)
        if not normalized_incoming:
            raise InputValidationError("Incoming message cannot be empty.")

        normalized_intention = (
            self.validation_service.normalize_text(request.intended_reply)
            if request.intended_reply
            else None
        )
        normalized_points = [
            cleaned
            for point in request.key_points
            if (cleaned := self.validation_service.normalize_text(point))
        ]
        if not normalized_intention and not normalized_points:
            raise InputValidationError(
                "Please provide either your intended reply or at least one key point."
            )

        prompt = build_smart_reply_prompt(
            incoming_message=normalized_incoming,
            intended_reply=normalized_intention,
            key_points=normalized_points,
            tone=request.tone,
        )

        try:
            raw_result = await self.provider.generate_smart_reply(
                normalized_incoming,
                normalized_intention,
                normalized_points,
                request.tone,
                prompt,
            )
        except ProviderExecutionError:
            raise
        except Exception as exc:
            raise ProviderExecutionError(f"Smart reply generation failed: {exc}") from exc

        reply = raw_result.reply.strip()
        if not reply:
            raise ResponseValidationError("Generated reply cannot be empty.")

        return SmartReplyResponse(
            reply=reply,
            needs_clarification=raw_result.needs_clarification,
            clarification_note=raw_result.clarification_note,
            tone=request.tone,
            model_used=raw_result.model_used,
            is_mock=raw_result.is_mock,
            usage=raw_result.usage,
        )


def get_smart_reply_service(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SmartReplyService:
    """Dependency provider for SmartReplyService."""
    settings = get_settings()
    provider = resolve_user_provider(settings, db, current_user)
    return SmartReplyService(provider=provider)
