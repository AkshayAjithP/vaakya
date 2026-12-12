from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.db.models import User
from app.db.session import get_db
from app.providers import ProviderExecutionError
from app.schemas.tone_analysis import ToneAnalysisRequest, ToneAnalysisResponse
from app.services.correction_service import ConfigurationError
from app.services.persistence_service import _add_usage_record
from app.services.rate_limit_service import rate_limit_ai
from app.services.response_service import ResponseValidationError
from app.services.tone_analysis_service import (
    ToneAnalysisService,
    get_tone_analysis_service,
)
from app.services.validation_service import InputValidationError

router = APIRouter(tags=["Tone Analysis"])


@router.post(
    "/analyze-tone",
    response_model=ToneAnalysisResponse,
    dependencies=[Depends(rate_limit_ai)],
    summary="Analyze tone, emotional signals, communication quality, and recipient perception",
)
async def analyze_tone(
    payload: ToneAnalysisRequest,
    service: ToneAnalysisService = Depends(get_tone_analysis_service),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ToneAnalysisResponse:
    """Analyze written communication using the configured AI provider."""
    try:
        result = await service.analyze(payload)
        _add_usage_record(
            db=db,
            user_id=current_user.id,
            operation="tone_analysis",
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
