from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.db.models import User
from app.db.session import get_db, set_rls_user_context
from app.services.auth_service import get_user_by_session_token


def get_optional_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User | None:
    """Return the authenticated user if a valid session cookie is present, else None."""
    cookie_name = get_settings().auth_cookie_name
    raw_token = request.cookies.get(cookie_name)
    if not raw_token:
        return None
    user = get_user_by_session_token(db, raw_token)
    if user is not None:
        set_rls_user_context(db, user.id)
    return user


def get_current_user(
    user: User | None = Depends(get_optional_current_user),
) -> User:
    """Enforce authentication on protected endpoints."""
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    return user


def get_current_admin_user(
    current_user: User = Depends(get_current_user),
) -> User:
    """Enforce administrator role on admin endpoints."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required.",
        )
    return current_user
