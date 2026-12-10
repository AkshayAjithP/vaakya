from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.api.dependencies import get_optional_current_user
from app.db.models import User
from app.db.session import get_db
from app.providers import ProviderExecutionError
from app.schemas.correction import CorrectionRequest, CorrectionResponse
from app.services.correction_service import (
    ConfigurationError,
    CorrectionEngine,
    get_correction_engine,
)
from app.services.persistence_service import record_correction
from app.services.rate_limit_service import rate_limit_ai
from app.services.response_service import ResponseValidationError
from app.services.validation_service import InputValidationError

router = APIRouter(tags=["Correction"])


@router.post(
    "/correct",
    response_model=CorrectionResponse,
    dependencies=[Depends(rate_limit_ai)],
    summary="Correct grammar and rewrite text in selected tones",
)
async def correct_text(
    payload: CorrectionRequest,
    engine: CorrectionEngine = Depends(get_correction_engine),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> CorrectionResponse:
    """Always returns Grammar Only plus rewrites for each requested tone."""
    try:
        result = await engine.process(payload)
        if current_user is not None:
            record_correction(db, current_user.id, payload, result)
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
