from datetime import datetime, timezone
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.security import (
    generate_session_token,
    hash_password,
    hash_session_token,
    session_expiry,
    verify_password,
)
from app.db.models import User, UserPreference, UserSession
from app.schemas.auth import RegisterRequest


class EmailAlreadyExistsError(ValueError):
    """Raised when registering with an email already in use."""


class InvalidCredentialsError(ValueError):
    """Raised on failed login attempts."""


def register_user(db: Session, payload: RegisterRequest) -> tuple[User, str]:
    existing = db.scalar(select(User).where(User.email == payload.email))
    if existing is not None:
        raise EmailAlreadyExistsError("An account with this email already exists.")

    user = User(
        email=payload.email,
        full_name=payload.full_name,
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)
    db.flush()

    prefs = UserPreference(user_id=user.id)
    db.add(prefs)

    raw_token = _create_session(db, user)
    db.commit()
    db.refresh(user)
    return user, raw_token


def authenticate_user(db: Session, email: str, password: str) -> tuple[User, str]:
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(password, user.password_hash):
        raise InvalidCredentialsError("Invalid email or password.")
    if not user.is_active:
        raise InvalidCredentialsError("Account is inactive.")

    raw_token = _create_session(db, user)
    db.commit()
    db.refresh(user)
    return user, raw_token


def get_user_by_session_token(db: Session, raw_token: str) -> User | None:
    if not raw_token:
        return None
    token_hash = hash_session_token(raw_token)
    now = datetime.now(timezone.utc)
    session = db.scalar(
        select(UserSession).where(
            UserSession.token_hash == token_hash,
            UserSession.revoked_at.is_(None),
            UserSession.expires_at > now,
        )
    )
    if session is None:
        return None
    user = db.get(User, session.user_id)
    if user is None or not user.is_active:
        return None
    return user


def revoke_session(db: Session, raw_token: str) -> None:
    if not raw_token:
        return
    token_hash = hash_session_token(raw_token)
    session = db.scalar(
        select(UserSession).where(
            UserSession.token_hash == token_hash,
            UserSession.revoked_at.is_(None),
        )
    )
    if session is not None:
        session.revoked_at = datetime.now(timezone.utc)
        db.commit()


def _create_session(db: Session, user: User) -> str:
    raw_token = generate_session_token()
    session = UserSession(
        user_id=user.id,
        token_hash=hash_session_token(raw_token),
        expires_at=session_expiry(),
    )
    db.add(session)
    return raw_token
