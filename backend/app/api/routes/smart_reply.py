from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.api.dependencies import get_optional_current_user
from app.db.models import User
from app.db.session import get_db
from app.providers import ProviderExecutionError
from app.schemas.smart_reply import SmartReplyRequest, SmartReplyResponse
from app.services.correction_service import ConfigurationError
from app.services.persistence_service import _add_usage_record
from app.services.rate_limit_service import rate_limit_ai
from app.services.response_service import ResponseValidationError
from app.services.smart_reply_service import SmartReplyService, get_smart_reply_service
from app.services.validation_service import InputValidationError

router = APIRouter(tags=["Smart Reply"])


@router.post(
    "/smart-reply",
    response_model=SmartReplyResponse,
    dependencies=[Depends(rate_limit_ai)],
    summary="Generate a contextual reply from incoming message, intention, and key points",
)
async def generate_smart_reply(
    payload: SmartReplyRequest,
    service: SmartReplyService = Depends(get_smart_reply_service),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> SmartReplyResponse:
    """Generate a structured reply using the configured AI provider."""
    try:
        result = await service.generate(payload)
        if current_user is not None:
            _add_usage_record(
                db=db,
                user_id=current_user.id,
                operation="smart_reply",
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
