from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.api.dependencies import get_optional_current_user
from app.db.models import User
from app.db.session import get_db
from app.providers import ProviderExecutionError
from app.schemas.explanations import ExplanationRequest, ExplanationResponse
from app.services.correction_service import ConfigurationError
from app.services.explanation_service import (
    ExplanationService,
    get_explanation_service,
)
from app.services.persistence_service import record_explanation
from app.services.rate_limit_service import rate_limit_ai
from app.services.response_service import ResponseValidationError
from app.services.validation_service import InputValidationError

router = APIRouter(tags=["Explanations"])


@router.post(
    "/explain",
    response_model=ExplanationResponse,
    dependencies=[Depends(rate_limit_ai)],
    summary="Explain grammar corrections made between original and corrected text",
)
async def explain_corrections(
    payload: ExplanationRequest,
    service: ExplanationService = Depends(get_explanation_service),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> ExplanationResponse:
    """Return educational explanations for changes between original_text and corrected_text."""
    try:
        result = await service.explain(payload)
        if current_user is not None:
            record_explanation(db, current_user.id, payload, result)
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
