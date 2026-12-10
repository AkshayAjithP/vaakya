import uuid
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.db.models import User
from app.db.session import get_db
from app.schemas.persistence import HistoryEntryResponse, HistoryListResponse
from app.services.persistence_service import (
    delete_history_entry,
    get_history_entry,
    list_history,
)

router = APIRouter(prefix="/history", tags=["History"])


@router.get("", response_model=HistoryListResponse, summary="List user history")
def get_user_history(
    search: str | None = Query(default=None, max_length=200),
    operation: str | None = Query(default=None, max_length=32),
    sort: Literal["newest", "oldest"] = Query(default="newest"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HistoryListResponse:
    items, total = list_history(
        db,
        user_id=current_user.id,
        search=search,
        operation=operation,
        sort=sort,
        limit=limit,
        offset=offset,
    )
    return HistoryListResponse(items=items, total=total)


@router.get(
    "/{record_id}",
    response_model=HistoryEntryResponse,
    summary="Get a single history record",
)
def get_history_record(
    record_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HistoryEntryResponse:
    entry = get_history_entry(db, user_id=current_user.id, record_id=record_id)
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="History record not found.",
        )
    return entry


@router.delete(
    "/{record_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a history record",
)
def remove_history_record(
    record_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    deleted = delete_history_entry(db, user_id=current_user.id, record_id=record_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="History record not found.",
        )
