from datetime import datetime, timezone
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.core.security import (
    generate_session_token,
    hash_password,
    hash_session_token,
    session_expiry,
    verify_password,
)
from app.db.models import ApprovedUser, User, UserPreference, UserSession
from app.db.session import set_rls_user_context
from app.schemas.auth import RegisterRequest
from app.services.allowlist_service import (
    get_approved_user,
    normalize_email,
    record_auth_audit,
)


class EmailAlreadyExistsError(ValueError):
    """Raised when registering with an email already in use."""


class InvalidCredentialsError(ValueError):
    """Raised on failed login attempts."""


class AllowlistDeniedError(PermissionError):
    """Raised when a Google-authenticated user is not allowlisted or is disabled."""

    def __init__(self, error_code: str, message: str) -> None:
        super().__init__(message)
        self.error_code = error_code


def register_user(db: Session, payload: RegisterRequest) -> tuple[User, str]:
    normalized = normalize_email(payload.email)
    existing = db.scalar(select(User).where(User.email == normalized))
    if existing is not None:
        raise EmailAlreadyExistsError("An account with this email already exists.")

    user = User(
        email=normalized,
        full_name=payload.full_name,
        password_hash=hash_password(payload.password),
        auth_provider="password",
        role="user",
        is_active=True,
    )
    db.add(user)
    db.flush()
    set_rls_user_context(db, user.id)

    prefs = UserPreference(user_id=user.id)
    db.add(prefs)

    raw_token = _create_session(db, user)
    db.commit()
    db.refresh(user)
    return user, raw_token


def authenticate_user(db: Session, email: str, password: str) -> tuple[User, str]:
    normalized = normalize_email(email)
    user = db.scalar(select(User).where(User.email == normalized))
    if (
        user is None
        or not user.password_hash
        or not verify_password(password, user.password_hash)
    ):
        raise InvalidCredentialsError("Invalid email or password.")
    if not user.is_active:
        raise InvalidCredentialsError("Account is inactive.")

    raw_token = _create_session(db, user)
    db.commit()
    db.refresh(user)
    return user, raw_token


def authenticate_google_user(
    db: Session,
    *,
    email: str,
    google_sub: str,
    full_name: str,
    ip_address: str | None = None,
) -> tuple[User, str]:
    """Verify allowlist membership, safely link/create User, and issue a session."""
    normalized = normalize_email(email)
    bootstrap_email = get_settings().normalized_admin_bootstrap_email

    if bootstrap_email and normalized == bootstrap_email:
        if db.bind is not None and db.bind.dialect.name == "postgresql":
            db.execute(
                text("SELECT pg_advisory_xact_lock(:lock_id)"),
                {"lock_id": 88397457},
            )
        approved = get_approved_user(db, normalized)
        existing_bootstrap = db.scalar(
            select(ApprovedUser)
            .where(ApprovedUser.added_by_email == "system-bootstrap")
        )
        if existing_bootstrap is None:
            if approved is None:
                try:
                    approved = ApprovedUser(
                        email=normalized,
                        is_active=True,
                        is_admin=True,
                        notes="Initial bootstrap administrator",
                        added_by_email="system-bootstrap",
                    )
                    db.add(approved)
                    db.flush()
                except IntegrityError:
                    db.rollback()
                    approved = get_approved_user(db, normalized)
            elif not approved.is_active or not approved.is_admin or approved.added_by_email != "system-bootstrap":
                approved.is_active = True
                approved.is_admin = True
                approved.added_by_email = "system-bootstrap"
                db.flush()

            record_auth_audit(
                db,
                email=normalized,
                event_type="admin_bootstrap_completed",
                detail="Initial bootstrap administrator provisioned",
                ip_address=ip_address,
            )
    else:
        approved = get_approved_user(db, normalized)

    if approved is None:
        record_auth_audit(
            db,
            email=normalized,
            event_type="login_denied_not_allowlisted",
            detail="Google account email is not on the approved allowlist",
            ip_address=ip_address,
        )
        db.commit()
        raise AllowlistDeniedError("access_restricted", "Access is restricted to approved users.")

    if not approved.is_active:
        existing_user = db.scalar(select(User).where(User.email == normalized))
        record_auth_audit(
            db,
            email=normalized,
            user_id=existing_user.id if existing_user is not None else None,
            event_type="login_denied_disabled",
            detail="Approved user entry is disabled",
            ip_address=ip_address,
        )
        db.commit()
        raise AllowlistDeniedError("account_disabled", "Your account access has been disabled.")

    expected_role = "admin" if approved.is_admin else "user"
    clean_name = (full_name or normalized.split("@", 1)[0]).strip()[:120] or "User"

    user = db.scalar(select(User).where(User.google_sub == google_sub))
    if user is not None:
        if user.email != normalized:
            record_auth_audit(
                db,
                email=normalized,
                user_id=user.id,
                event_type="login_denied_invalid_identity",
                detail="Google subject is linked to a different email",
                ip_address=ip_address,
            )
            db.commit()
            raise AllowlistDeniedError(
                "identity_mismatch",
                "Google account identity does not match the registered email.",
            )
        if not user.is_active:
            record_auth_audit(
                db,
                email=normalized,
                user_id=user.id,
                event_type="login_denied_disabled",
                detail="Application user account is inactive",
                ip_address=ip_address,
            )
            db.commit()
            raise AllowlistDeniedError("account_disabled", "Your account access has been disabled.")
        user.role = expected_role
        if clean_name and not user.full_name:
            user.full_name = clean_name
    else:
        user = db.scalar(select(User).where(User.email == normalized))
        if user is not None:
            if user.google_sub is not None and user.google_sub != google_sub:
                record_auth_audit(
                    db,
                    email=normalized,
                    user_id=user.id,
                    event_type="login_denied_invalid_identity",
                    detail="Email is already linked to a different Google subject",
                    ip_address=ip_address,
                )
                db.commit()
                raise AllowlistDeniedError(
                    "identity_mismatch",
                    "Google account identity does not match the registered email.",
                )
            if not user.is_active:
                record_auth_audit(
                    db,
                    email=normalized,
                    user_id=user.id,
                    event_type="login_denied_disabled",
                    detail="Application user account is inactive",
                    ip_address=ip_address,
                )
                db.commit()
                raise AllowlistDeniedError("account_disabled", "Your account access has been disabled.")
            user.google_sub = google_sub
            user.role = expected_role
            if not user.full_name:
                user.full_name = clean_name
        else:
            try:
                user = User(
                    email=normalized,
                    full_name=clean_name,
                    password_hash=None,
                    google_sub=google_sub,
                    auth_provider="google",
                    role=expected_role,
                    is_active=True,
                )
                db.add(user)
                db.flush()
                set_rls_user_context(db, user.id)
                db.add(UserPreference(user_id=user.id))
            except IntegrityError:
                db.rollback()
                user = db.scalar(select(User).where(User.email == normalized))
                if user is None or not user.is_active:
                    raise AllowlistDeniedError(
                        "access_restricted",
                        "Unable to complete sign-in. Please try again.",
                    )
                if user.google_sub is not None and user.google_sub != google_sub:
                    raise AllowlistDeniedError(
                        "identity_mismatch",
                        "Google account identity does not match the registered email.",
                    )
                user.google_sub = google_sub
                user.role = expected_role

    raw_token = _create_session(db, user)
    record_auth_audit(
        db,
        email=normalized,
        user_id=user.id,
        event_type="login_success",
        detail="Google OIDC sign-in succeeded",
        ip_address=ip_address,
    )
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

    approved = get_approved_user(db, user.email)
    if approved is None or not approved.is_active:
        return None

    expected_role = "admin" if approved.is_admin else "user"
    if user.role != expected_role:
        user.role = expected_role
        db.commit()
        db.refresh(user)

    return user


def revoke_session(
    db: Session,
    raw_token: str,
    *,
    ip_address: str | None = None,
) -> None:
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
        user = db.get(User, session.user_id)
        if user is not None:
            record_auth_audit(
                db,
                email=user.email,
                user_id=user.id,
                event_type="logout",
                detail="User signed out",
                ip_address=ip_address,
            )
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
