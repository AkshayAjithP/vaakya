import uuid
from datetime import datetime, timezone
from sqlalchemy import select, update
from sqlalchemy.orm import Session
from app.db.models import ApprovedUser, AuthAuditLog, User, UserSession


def normalize_email(email: str) -> str:
    """Normalize an email address to trimmed lowercase."""
    return email.strip().lower()


def get_approved_user(db: Session, email: str) -> ApprovedUser | None:
    """Look up an ApprovedUser record by normalized email."""
    normalized = normalize_email(email)
    return db.scalar(select(ApprovedUser).where(ApprovedUser.email == normalized))


def record_auth_audit(
    db: Session,
    *,
    email: str,
    event_type: str,
    user_id: uuid.UUID | None = None,
    detail: str | None = None,
    ip_address: str | None = None,
) -> AuthAuditLog:
    """Append an authentication or access-control audit event without secrets."""
    entry = AuthAuditLog(
        email=normalize_email(email) or "unknown",
        user_id=user_id,
        event_type=event_type,
        detail=detail[:255] if detail else None,
        ip_address=ip_address[:64] if ip_address else None,
    )
    db.add(entry)
    return entry


def revoke_user_access(
    db: Session,
    *,
    email: str,
    reason: str = "Access revoked",
    ip_address: str | None = None,
    commit: bool = True,
) -> int:
    """Transactionally deactivate a user and revoke all active sessions."""
    normalized = normalize_email(email)
    now = datetime.now(timezone.utc)
    revoked_count = 0

    user = db.scalar(select(User).where(User.email == normalized))
    if user is not None:
        user.is_active = False
        result = db.execute(
            update(UserSession)
            .where(
                UserSession.user_id == user.id,
                UserSession.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        revoked_count = int(result.rowcount or 0)

    record_auth_audit(
        db,
        email=normalized,
        user_id=user.id if user is not None else None,
        event_type="session_revoked",
        detail=f"{reason} ({revoked_count} active session(s) revoked)",
        ip_address=ip_address,
    )
    if commit:
        db.commit()
    return revoked_count


def restore_user_access(
    db: Session,
    *,
    email: str,
    is_admin: bool | None = None,
    commit: bool = True,
) -> None:
    """Re-enable an approved user and corresponding User account without restoring old sessions."""
    normalized = normalize_email(email)
    approved = get_approved_user(db, normalized)
    if approved is not None:
        approved.is_active = True
        if is_admin is not None:
            approved.is_admin = is_admin

    user = db.scalar(select(User).where(User.email == normalized))
    if user is not None:
        user.is_active = True
        if is_admin is not None:
            user.role = "admin" if is_admin else "user"
    if commit:
        db.commit()
