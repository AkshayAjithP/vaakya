from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.api.dependencies import get_optional_current_user
from app.db.models import User
from app.db.session import get_db
from app.providers import ProviderExecutionError
from app.schemas.transformations import TransformationRequest, TransformationResponse
from app.services.correction_service import ConfigurationError
from app.services.persistence_service import record_transformation
from app.services.rate_limit_service import rate_limit_ai
from app.services.response_service import ResponseValidationError
from app.services.transformation_service import (
    TransformationService,
    get_transformation_service,
)
from app.services.validation_service import InputValidationError

router = APIRouter(tags=["Transformations"])


@router.post(
    "/transform",
    response_model=TransformationResponse,
    dependencies=[Depends(rate_limit_ai)],
    summary="Rephrase, shorten, expand, improve clarity, or apply custom instructions",
)
async def transform_text(
    payload: TransformationRequest,
    service: TransformationService = Depends(get_transformation_service),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> TransformationResponse:
    """Execute a Phase 4 text transformation."""
    try:
        result = await service.transform(payload)
        if current_user is not None:
            record_transformation(db, current_user.id, payload, result)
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
