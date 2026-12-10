from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.api.dependencies import get_optional_current_user
from app.db.models import User
from app.db.session import get_db
from app.providers import ProviderExecutionError
from app.schemas.translation import TranslationRequest, TranslationResponse
from app.services.correction_service import ConfigurationError
from app.services.persistence_service import _add_usage_record
from app.services.rate_limit_service import rate_limit_ai
from app.services.response_service import ResponseValidationError
from app.services.translation_service import (
    TranslationService,
    get_translation_service,
)
from app.services.validation_service import InputValidationError

router = APIRouter(tags=["Translation"])


@router.post(
    "/translate",
    response_model=TranslationResponse,
    dependencies=[Depends(rate_limit_ai)],
    summary="Translate text into English, Malayalam, Hindi, Marathi, or Manglish",
)
async def translate_text(
    payload: TranslationRequest,
    service: TranslationService = Depends(get_translation_service),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> TranslationResponse:
    """Auto-detect source language and translate or transliterate to the target language."""
    try:
        result = await service.translate(payload)
        if current_user is not None:
            _add_usage_record(
                db=db,
                user_id=current_user.id,
                operation=f"translate_{result.target_language.value}",
                model_used=result.model_used,
                is_mock=result.is_mock,
                usage=result.usage,
            )
            db.commit()
        return result
    except ConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(exc),
        ) from exc
    except InputValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except ProviderExecutionError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=str(exc),
        ) from exc
    except ResponseValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc
