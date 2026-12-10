from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.db.models import User
from app.db.session import get_db
from app.schemas.persistence import UsageSummaryResponse
from app.services.persistence_service import get_usage_summary

router = APIRouter(prefix="/usage", tags=["Usage"])


@router.get("", response_model=UsageSummaryResponse, summary="Get user AI usage summary")
def read_usage_summary(
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UsageSummaryResponse:
    return get_usage_summary(db, user_id=current_user.id, limit=limit)
