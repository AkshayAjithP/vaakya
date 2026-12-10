import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.db.models import User
from app.db.session import get_db
from app.schemas.persistence import (
    SavedResultCreate,
    SavedResultListResponse,
    SavedResultResponse,
)
from app.services.persistence_service import (
    delete_saved_result,
    list_saved_results,
    save_result,
)

router = APIRouter(prefix="/saved", tags=["Saved Results"])


@router.get("", response_model=SavedResultListResponse, summary="List saved results")
def get_saved_results(
    search: str | None = Query(default=None, max_length=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SavedResultListResponse:
    rows = list_saved_results(db, user_id=current_user.id, search=search)
    items = [SavedResultResponse.model_validate(r) for r in rows]
    return SavedResultListResponse(items=items, total=len(items))


@router.post(
    "",
    response_model=SavedResultResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Save a generated result",
)
def create_saved_result(
    payload: SavedResultCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SavedResultResponse:
    saved = save_result(db, user_id=current_user.id, payload=payload)
    return SavedResultResponse.model_validate(saved)


@router.delete(
    "/{saved_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a saved result",
)
def remove_saved_result(
    saved_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    deleted = delete_saved_result(db, user_id=current_user.id, saved_id=saved_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Saved result not found.",
        )
