from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.db.models import User
from app.db.session import get_db
from app.schemas.persistence import UserPreferenceResponse, UserPreferenceUpdate
from app.services.persistence_service import (
    get_or_create_preferences,
    update_preferences,
)

router = APIRouter(prefix="/preferences", tags=["Preferences"])


@router.get("", response_model=UserPreferenceResponse, summary="Get user preferences")
def read_preferences(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserPreferenceResponse:
    return get_or_create_preferences(db, current_user.id)


@router.put("", response_model=UserPreferenceResponse, summary="Update user preferences")
def save_preferences(
    payload: UserPreferenceUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserPreferenceResponse:
    try:
        return update_preferences(db, current_user.id, payload)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
