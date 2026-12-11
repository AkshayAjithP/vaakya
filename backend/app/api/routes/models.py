from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.db.models import User, UserPreference
from app.db.session import get_db
from app.schemas.models import AIModelUserItem, AIModelUserListResponse
from app.services.model_service import (
    ModelConfigurationError,
    get_default_model,
    list_enabled_models,
    resolve_effective_model,
)

router = APIRouter(prefix="/models", tags=["AI Models"])


@router.get(
    "",
    response_model=AIModelUserListResponse,
    summary="List enabled AI models and current user's effective model",
)
def get_available_models(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIModelUserListResponse:
    enabled = list_enabled_models(db)
    try:
        default_model = get_default_model(db)
        effective_model_id = resolve_effective_model(db, current_user)
    except ModelConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(exc),
        ) from exc

    preferred_model_id = db.scalar(
        select(UserPreference.preferred_model).where(
            UserPreference.user_id == current_user.id
        )
    )

    return AIModelUserListResponse(
        items=[AIModelUserItem.model_validate(item) for item in enabled],
        effective_model_id=effective_model_id,
        preferred_model_id=preferred_model_id,
        default_model_id=default_model.model_id,
    )
