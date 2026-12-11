from fastapi import Depends
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.core.config import get_settings
from app.db.models import User
from app.db.session import get_db
from app.prompts.explanations import build_explanation_prompt
from app.providers import BaseCorrectionProvider, ProviderExecutionError
from app.schemas.correction import CorrectionRequest
from app.schemas.explanations import (
    ExplanationItem,
    ExplanationRequest,
    ExplanationResponse,
)
from app.services.correction_service import resolve_user_provider
from app.services.response_service import ResponseValidationError
from app.services.validation_service import ValidationService


class ExplanationService:
    """Orchestrates input validation, explanation generation, and response validation."""

    def __init__(
        self,
        provider: BaseCorrectionProvider,
        validation_service: ValidationService | None = None,
    ) -> None:
        self.provider = provider
        self.validation_service = validation_service or ValidationService()

    async def explain(self, request: ExplanationRequest) -> ExplanationResponse:
        validated_original = self.validation_service.validate(
            CorrectionRequest(text=request.original_text, tones=[])
        )
        validated_corrected = self.validation_service.validate(
            CorrectionRequest(text=request.corrected_text, tones=[])
        )

        if validated_original.normalized_text == validated_corrected.normalized_text:
            return ExplanationResponse(
                original_text=validated_original.original_text,
                corrected_text=validated_corrected.original_text,
                explanations=[],
                model_used=self.provider.model_name,
                is_mock=self.provider.is_mock,
                usage=None,
            )

        prompt = build_explanation_prompt(
            validated_original.normalized_text,
            validated_corrected.normalized_text,
        )

        try:
            raw_result = await self.provider.generate_explanations(
                validated_original.normalized_text,
                validated_corrected.normalized_text,
                prompt,
            )
        except ProviderExecutionError:
            raise
        except Exception as exc:
            raise ProviderExecutionError(f"Explanation processing failed: {exc}") from exc

        validated_items: list[ExplanationItem] = []
        seen_pairs: set[tuple[str, str]] = set()

        for item in raw_result.explanations:
            orig = item.original.strip()
            corr = item.corrected.strip()
            cat = item.category.strip()
            expl = item.explanation.strip()
            rule = item.rule.strip() if isinstance(item.rule, str) and item.rule.strip() else None

            if not orig or not corr or not cat or not expl:
                raise ResponseValidationError(
                    "Explanation item is missing required text fields."
                )
            if orig == corr:
                raise ResponseValidationError(
                    f"Unchanged segment '{orig}' was reported as corrected."
                )

            dedup_key = (orig.lower(), corr.lower())
            if dedup_key in seen_pairs:
                raise ResponseValidationError(
                    f"Duplicate explanation returned for '{orig}' -> '{corr}'."
                )
            seen_pairs.add(dedup_key)

            validated_items.append(
                ExplanationItem(
                    original=orig,
                    corrected=corr,
                    category=cat,
                    explanation=expl,
                    rule=rule,
                )
            )

        return ExplanationResponse(
            original_text=validated_original.original_text,
            corrected_text=validated_corrected.original_text,
            explanations=validated_items,
            model_used=raw_result.model_used,
            is_mock=raw_result.is_mock,
            usage=raw_result.usage,
        )


def get_explanation_service(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExplanationService:
    """Dependency provider for ExplanationService."""
    settings = get_settings()
    provider = resolve_user_provider(settings, db, current_user)
    return ExplanationService(provider=provider)
