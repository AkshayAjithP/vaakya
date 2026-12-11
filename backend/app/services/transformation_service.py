from fastapi import Depends
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.core.config import get_settings
from app.db.models import User
from app.db.session import get_db
from app.prompts.transformations import build_transformation_prompt
from app.providers import BaseCorrectionProvider, ProviderExecutionError
from app.schemas.correction import CorrectionRequest
from app.schemas.transformations import (
    OPERATION_EXPECTED_COUNT,
    TransformationItem,
    TransformationRequest,
    TransformationResponse,
)
from app.services.correction_service import resolve_user_provider
from app.services.response_service import ResponseValidationError
from app.services.validation_service import ValidationService


class TransformationService:
    """Orchestrates input validation, transformation prompt execution, and output validation."""

    def __init__(
        self,
        provider: BaseCorrectionProvider,
        validation_service: ValidationService | None = None,
    ) -> None:
        self.provider = provider
        self.validation_service = validation_service or ValidationService()

    async def transform(self, request: TransformationRequest) -> TransformationResponse:
        validated = self.validation_service.validate(
            CorrectionRequest(text=request.text, tones=[])
        )
        prompt = build_transformation_prompt(
            validated.normalized_text,
            request.operation,
            instructions=request.instructions,
        )

        try:
            raw_result = await self.provider.generate_transformation(
                validated.normalized_text,
                request.operation,
                prompt,
            )
        except ProviderExecutionError:
            raise
        except Exception as exc:
            raise ProviderExecutionError(f"Transformation processing failed: {exc}") from exc

        expected_count = OPERATION_EXPECTED_COUNT[request.operation]
        if len(raw_result.results) != expected_count:
            raise ResponseValidationError(
                f"Expected {expected_count} alternatives for '{request.operation.value}', "
                f"received {len(raw_result.results)}."
            )

        seen_texts: set[str] = set()
        normalized_items: list[TransformationItem] = []
        for idx, item in enumerate(raw_result.results, start=1):
            cleaned = item.text.strip()
            if not cleaned:
                raise ResponseValidationError(
                    f"Empty alternative at position {idx} for '{request.operation.value}'."
                )
            dedup_key = cleaned.lower()
            if dedup_key in seen_texts:
                raise ResponseValidationError(
                    f"Duplicate alternative returned for '{request.operation.value}'."
                )
            seen_texts.add(dedup_key)
            normalized_items.append(TransformationItem(id=str(idx), text=cleaned))

        return TransformationResponse(
            original_text=validated.original_text,
            operation=request.operation,
            results=normalized_items,
            model_used=raw_result.model_used,
            is_mock=raw_result.is_mock,
            usage=raw_result.usage,
        )


def get_transformation_service(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TransformationService:
    """Dependency provider for TransformationService."""
    settings = get_settings()
    provider = resolve_user_provider(settings, db, current_user)
    return TransformationService(provider=provider)
