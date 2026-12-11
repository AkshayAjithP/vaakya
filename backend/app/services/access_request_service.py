import uuid
from datetime import datetime, timezone
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.db.models import AccessRequest, ApprovedUser, User
from app.services.allowlist_service import (
    get_approved_user,
    normalize_email,
    record_auth_audit,
)


class AccessRequestNotFoundError(LookupError):
    """Raised when an access request record does not exist."""


class AccessRequestStateError(ValueError):
    """Raised when attempting to review a non-pending access request."""


def submit_access_request(
    db: Session,
    *,
    email: str,
    ip_address: str | None = None,
) -> tuple[AccessRequest | None, bool]:
    """Create a pending access request when eligible, returning (entry, created_new)."""
    normalized = normalize_email(email)

    existing_approved = get_approved_user(db, normalized)
    if existing_approved is not None and existing_approved.is_active:
        return None, False

    existing_pending = db.scalar(
        select(AccessRequest).where(
            AccessRequest.email == normalized,
            AccessRequest.status == "pending",
        )
    )
    if existing_pending is not None:
        return None, False

    entry = AccessRequest(email=normalized, status="pending")
    db.add(entry)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        return None, False

    record_auth_audit(
        db,
        email=normalized,
        event_type="access_request_submitted",
        detail="Access request submitted",
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(entry)
    return entry, True


def list_access_requests(
    db: Session,
    *,
    status_filter: str | None = None,
    search: str | None = None,
    limit: int = 25,
    offset: int = 0,
) -> tuple[list[AccessRequest], int, int]:
    """List access requests sorted newest-first along with total and pending counts."""
    stmt = select(AccessRequest)
    count_stmt = select(func.count(AccessRequest.id))

    if status_filter and status_filter.strip():
        clean_status = status_filter.strip().lower()
        stmt = stmt.where(AccessRequest.status == clean_status)
        count_stmt = count_stmt.where(AccessRequest.status == clean_status)

    if search and search.strip():
        pattern = f"%{search.strip().lower()}%"
        stmt = stmt.where(AccessRequest.email.ilike(pattern))
        count_stmt = count_stmt.where(AccessRequest.email.ilike(pattern))

    total = int(db.scalar(count_stmt) or 0)
    pending_count = int(
        db.scalar(
            select(func.count(AccessRequest.id)).where(AccessRequest.status == "pending")
        )
        or 0
    )
    rows = list(
        db.scalars(
            stmt.order_by(AccessRequest.requested_at.desc(), AccessRequest.created_at.desc())
            .offset(offset)
            .limit(limit)
        ).all()
    )
    return rows, total, pending_count


def approve_access_request(
    db: Session,
    request_id: uuid.UUID,
    *,
    admin_user: User,
    ip_address: str | None = None,
) -> AccessRequest:
    """Approve a pending access request and upsert/reactivate the ApprovedUser entry."""
    entry = db.scalar(
        select(AccessRequest).where(AccessRequest.id == request_id).with_for_update()
    )
    if entry is None:
        raise AccessRequestNotFoundError("Access request not found.")
    if entry.status != "pending":
        raise AccessRequestStateError(
            f"Access request has already been {entry.status}."
        )

    approved = db.scalar(
        select(ApprovedUser)
        .where(ApprovedUser.email == entry.email)
        .with_for_update()
    )
    if approved is None:
        approved = ApprovedUser(
            email=entry.email,
            is_active=True,
            is_admin=False,
            notes="Approved from access request",
            added_by_email=admin_user.email,
        )
        db.add(approved)
    elif not approved.is_active:
        approved.is_active = True

    entry.status = "approved"
    entry.reviewed_at = datetime.now(timezone.utc)
    entry.reviewed_by_email = admin_user.email
    entry.rejection_reason = None

    record_auth_audit(
        db,
        email=entry.email,
        user_id=admin_user.id,
        event_type="access_request_approved",
        detail=f"Access request approved by {admin_user.email}",
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(entry)
    return entry


def reject_access_request(
    db: Session,
    request_id: uuid.UUID,
    *,
    rejection_reason: str | None,
    admin_user: User,
    ip_address: str | None = None,
) -> AccessRequest:
    """Reject a pending access request with optional reason and audit logging."""
    entry = db.scalar(
        select(AccessRequest).where(AccessRequest.id == request_id).with_for_update()
    )
    if entry is None:
        raise AccessRequestNotFoundError("Access request not found.")
    if entry.status != "pending":
        raise AccessRequestStateError(
            f"Access request has already been {entry.status}."
        )

    entry.status = "rejected"
    entry.reviewed_at = datetime.now(timezone.utc)
    entry.reviewed_by_email = admin_user.email
    entry.rejection_reason = rejection_reason

    record_auth_audit(
        db,
        email=entry.email,
        user_id=admin_user.id,
        event_type="access_request_rejected",
        detail=f"Access request rejected by {admin_user.email}",
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(entry)
    return entry
