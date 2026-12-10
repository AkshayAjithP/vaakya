import logging
from datetime import datetime, timezone
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from app.api.dependencies import get_optional_current_user
from app.core.config import get_settings
from app.db.models import User
from app.db.session import get_db

logger = logging.getLogger(__name__)


def _client_ip(request: Request) -> str:
    """Extract client IP safely behind Cloud Run / Google Front End (rightmost forwarded hop)."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        parts = [part.strip() for part in forwarded.split(",") if part.strip()]
        if parts:
            return parts[-1]
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def enforce_rate_limit(
    *,
    db: Session,
    scope: str,
    identifier: str,
    limit_per_minute: int,
) -> None:
    """Atomic PostgreSQL-backed fixed-window rate limiter shared across Cloud Run instances."""
    settings = get_settings()
    if not settings.rate_limit_enabled or limit_per_minute <= 0:
        return

    now = datetime.now(timezone.utc)
    window_id = int(now.timestamp() // 60)
    bucket_key = f"{scope}:{identifier}:{window_id}"
    expires_at = datetime.fromtimestamp((window_id + 2) * 60, tz=timezone.utc)

    try:
        result = db.execute(
            text(
                """
                INSERT INTO rate_limit_buckets (bucket_key, count, expires_at)
                VALUES (:bucket_key, 1, :expires_at)
                ON CONFLICT (bucket_key)
                DO UPDATE SET count = rate_limit_buckets.count + 1
                RETURNING count
                """
            ),
            {"bucket_key": bucket_key, "expires_at": expires_at},
        )
        count = int(result.scalar_one())
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.warning("Rate limiter DB error (failing open): %s", type(exc).__name__)
        return

    if count > limit_per_minute:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Please wait a moment before trying again.",
        )


def rate_limit_auth(request: Request, db: Session = Depends(get_db)) -> None:
    settings = get_settings()
    enforce_rate_limit(
        db=db,
        scope="auth",
        identifier=f"ip:{_client_ip(request)}",
        limit_per_minute=settings.rate_limit_auth_per_minute,
    )


def rate_limit_ai(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> None:
    settings = get_settings()
    identifier = (
        f"user:{current_user.id}"
        if current_user is not None
        else f"ip:{_client_ip(request)}"
    )
    enforce_rate_limit(
        db=db,
        scope="ai",
        identifier=identifier,
        limit_per_minute=settings.rate_limit_ai_per_minute,
    )
