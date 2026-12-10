import secrets
from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.db.session import get_db
from app.services.persistence_service import cleanup_expired_records

router = APIRouter(prefix="/internal", tags=["Maintenance"])


@router.post(
    "/cleanup-sessions",
    summary="Purge expired/revoked sessions and expired rate-limit buckets (Cloud Scheduler)",
)
def run_session_cleanup(
    x_scheduler_secret: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    expected = get_settings().scheduler_secret.strip()
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Scheduler cleanup secret is not configured.",
        )
    if not x_scheduler_secret or not secrets.compare_digest(x_scheduler_secret, expected):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid scheduler secret.",
        )
    return cleanup_expired_records(db)
