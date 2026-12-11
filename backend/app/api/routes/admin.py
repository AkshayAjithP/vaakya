import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_admin_user
from app.core.config import get_settings
from app.db.models import ApprovedUser, AuthAuditLog, User
from app.db.session import get_db
from app.schemas.access_requests import (
    AccessRequestListResponse,
    AccessRequestRejectRequest,
    AccessRequestResponse,
)
from app.schemas.admin import (
    AdminSummaryResponse,
    ApprovedUserCreateRequest,
    ApprovedUserListResponse,
    ApprovedUserResponse,
    ApprovedUserUpdateRequest,
    AuthAuditLogListResponse,
    AuthAuditLogResponse,
)
from app.schemas.models import (
    AIModelAdminListResponse,
    AIModelAdminResponse,
    AIModelCreateRequest,
    AIModelUpdateRequest,
)
from app.services.access_request_service import (
    AccessRequestNotFoundError,
    AccessRequestStateError,
    approve_access_request,
    list_access_requests,
    reject_access_request,
)
from app.services.allowlist_service import (
    normalize_email,
    record_auth_audit,
    restore_user_access,
    revoke_user_access,
)
from app.services.model_service import (
    ModelConflictError,
    ModelNotFoundError,
    ModelRuleError,
    add_model,
    delete_model,
    list_all_models,
    update_model,
)
from app.services.rate_limit_service import _client_ip

router = APIRouter(prefix="/admin", tags=["Administration"])


def _to_approved_response(
    entry: ApprovedUser,
    bootstrap_email: str | None,
) -> ApprovedUserResponse:
    return ApprovedUserResponse(
        id=entry.id,
        email=entry.email,
        is_active=entry.is_active,
        is_admin=entry.is_admin,
        notes=entry.notes,
        added_by_email=entry.added_by_email,
        is_bootstrap_admin=bool(bootstrap_email and entry.email == bootstrap_email),
        created_at=entry.created_at,
        updated_at=entry.updated_at,
    )


def _count_active_admins(db: Session, *, lock: bool = False) -> int:
    stmt = select(ApprovedUser.id).where(
        ApprovedUser.is_active.is_(True),
        ApprovedUser.is_admin.is_(True),
    )
    if lock:
        stmt = stmt.with_for_update()
    return len(db.scalars(stmt).all())


@router.get("/summary", response_model=AdminSummaryResponse)
def get_admin_summary(
    _admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AdminSummaryResponse:
    total_approved = int(db.scalar(select(func.count(ApprovedUser.id))) or 0)
    active_users = int(
        db.scalar(select(func.count(ApprovedUser.id)).where(ApprovedUser.is_active.is_(True)))
        or 0
    )
    disabled_users = total_approved - active_users
    administrators = _count_active_admins(db)
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    recent_logins_24h = int(
        db.scalar(
            select(func.count(AuthAuditLog.id)).where(
                AuthAuditLog.event_type == "login_success",
                AuthAuditLog.created_at >= since,
            )
        )
        or 0
    )
    return AdminSummaryResponse(
        total_approved=total_approved,
        active_users=active_users,
        disabled_users=disabled_users,
        administrators=administrators,
        recent_logins_24h=recent_logins_24h,
    )


@router.get("/allowlist", response_model=ApprovedUserListResponse)
def list_allowlist(
    search: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> ApprovedUserListResponse:
    stmt = select(ApprovedUser)
    count_stmt = select(func.count(ApprovedUser.id))
    if search and search.strip():
        pattern = f"%{search.strip().lower()}%"
        stmt = stmt.where(ApprovedUser.email.ilike(pattern))
        count_stmt = count_stmt.where(ApprovedUser.email.ilike(pattern))

    total = int(db.scalar(count_stmt) or 0)
    rows = db.scalars(
        stmt.order_by(ApprovedUser.created_at.desc()).offset(offset).limit(limit)
    ).all()
    bootstrap_email = get_settings().normalized_admin_bootstrap_email
    return ApprovedUserListResponse(
        items=[_to_approved_response(row, bootstrap_email) for row in rows],
        total=total,
    )


@router.post(
    "/allowlist",
    response_model=ApprovedUserResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_approved_user(
    payload: ApprovedUserCreateRequest,
    request: Request,
    admin_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> ApprovedUserResponse:
    normalized = normalize_email(payload.email)
    existing = db.scalar(select(ApprovedUser).where(ApprovedUser.email == normalized))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email is already on the allowlist.",
        )

    entry = ApprovedUser(
        email=normalized,
        is_active=True,
        is_admin=payload.is_admin,
        notes=payload.notes,
        added_by_email=admin_user.email,
    )
    db.add(entry)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email is already on the allowlist.",
        ) from exc

    record_auth_audit(
        db,
        email=normalized,
        user_id=admin_user.id,
        event_type="admin_allowlist_add",
        detail=f"Added to allowlist by {admin_user.email} (admin={payload.is_admin})",
        ip_address=_client_ip(request),
    )
    db.commit()
    db.refresh(entry)
    return _to_approved_response(entry, get_settings().normalized_admin_bootstrap_email)


@router.patch("/allowlist/{entry_id}", response_model=ApprovedUserResponse)
def update_approved_user(
    entry_id: uuid.UUID,
    payload: ApprovedUserUpdateRequest,
    request: Request,
    admin_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> ApprovedUserResponse:
    entry = db.scalar(
        select(ApprovedUser).where(ApprovedUser.id == entry_id).with_for_update()
    )
    if entry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Allowlist entry not found.")

    bootstrap_email = get_settings().normalized_admin_bootstrap_email
    is_bootstrap = bool(bootstrap_email and entry.email == bootstrap_email)
    is_self = entry.email == admin_user.email
    ip_address = _client_ip(request)

    new_active = entry.is_active if payload.is_active is None else payload.is_active
    new_admin = entry.is_admin if payload.is_admin is None else payload.is_admin

    if is_bootstrap and (not new_active or not new_admin):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The bootstrap administrator cannot be disabled or demoted.",
        )
    if is_self and (not new_active or not new_admin):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot disable or demote your own administrator account.",
        )

    was_active_admin = entry.is_active and entry.is_admin
    will_be_active_admin = new_active and new_admin
    if was_active_admin and not will_be_active_admin and _count_active_admins(db, lock=True) <= 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot disable or demote the last active administrator.",
        )

    prev_active = entry.is_active
    prev_admin = entry.is_admin

    if "notes" in payload.model_fields_set:
        entry.notes = payload.notes

    entry.is_active = new_active
    entry.is_admin = new_admin

    linked_user = db.scalar(select(User).where(User.email == entry.email))
    if linked_user is not None:
        linked_user.role = "admin" if new_admin else "user"

    db.flush()

    if prev_active and not new_active:
        revoke_user_access(
            db,
            email=entry.email,
            reason=f"Disabled by {admin_user.email}",
            ip_address=ip_address,
            commit=False,
        )
        record_auth_audit(
            db,
            email=entry.email,
            user_id=admin_user.id,
            event_type="admin_allowlist_disable",
            detail=f"Access disabled by {admin_user.email}",
            ip_address=ip_address,
        )
    elif not prev_active and new_active:
        restore_user_access(db, email=entry.email, is_admin=new_admin, commit=False)
        record_auth_audit(
            db,
            email=entry.email,
            user_id=admin_user.id,
            event_type="admin_allowlist_enable",
            detail=f"Access re-enabled by {admin_user.email}",
            ip_address=ip_address,
        )

    if prev_admin != new_admin:
        record_auth_audit(
            db,
            email=entry.email,
            user_id=admin_user.id,
            event_type="admin_role_updated",
            detail=f"Role updated to {'admin' if new_admin else 'user'} by {admin_user.email}",
            ip_address=ip_address,
        )

    db.commit()
    db.refresh(entry)
    return _to_approved_response(entry, bootstrap_email)


@router.delete("/allowlist/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_approved_user(
    entry_id: uuid.UUID,
    request: Request,
    admin_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> None:
    entry = db.scalar(
        select(ApprovedUser).where(ApprovedUser.id == entry_id).with_for_update()
    )
    if entry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Allowlist entry not found.")

    bootstrap_email = get_settings().normalized_admin_bootstrap_email
    if bootstrap_email and entry.email == bootstrap_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The bootstrap administrator cannot be removed.",
        )
    if entry.email == admin_user.email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot remove your own administrator account.",
        )
    if entry.is_active and entry.is_admin and _count_active_admins(db, lock=True) <= 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot remove the last active administrator.",
        )

    ip_address = _client_ip(request)
    target_email = entry.email

    revoke_user_access(
        db,
        email=target_email,
        reason=f"Removed from allowlist by {admin_user.email}",
        ip_address=ip_address,
        commit=False,
    )
    db.delete(entry)
    record_auth_audit(
        db,
        email=target_email,
        user_id=admin_user.id,
        event_type="admin_allowlist_remove",
        detail=f"Removed from allowlist by {admin_user.email}",
        ip_address=ip_address,
    )
    db.commit()


@router.get("/audit-logs", response_model=AuthAuditLogListResponse)
def list_audit_logs(
    email: str | None = Query(default=None, max_length=255),
    event_type: str | None = Query(default=None, max_length=64),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AuthAuditLogListResponse:
    stmt = select(AuthAuditLog)
    count_stmt = select(func.count(AuthAuditLog.id))

    if email and email.strip():
        pattern = f"%{email.strip().lower()}%"
        stmt = stmt.where(AuthAuditLog.email.ilike(pattern))
        count_stmt = count_stmt.where(AuthAuditLog.email.ilike(pattern))

    if event_type and event_type.strip():
        clean_event = event_type.strip()
        stmt = stmt.where(AuthAuditLog.event_type == clean_event)
        count_stmt = count_stmt.where(AuthAuditLog.event_type == clean_event)

    total = int(db.scalar(count_stmt) or 0)
    rows = db.scalars(
        stmt.order_by(AuthAuditLog.created_at.desc()).offset(offset).limit(limit)
    ).all()
    return AuthAuditLogListResponse(
        items=[AuthAuditLogResponse.model_validate(row) for row in rows],
        total=total,
    )


@router.get("/models", response_model=AIModelAdminListResponse)
def admin_list_models(
    _admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AIModelAdminListResponse:
    items = list_all_models(db)
    return AIModelAdminListResponse(
        items=[AIModelAdminResponse.model_validate(item) for item in items],
        total=len(items),
    )


@router.post(
    "/models",
    response_model=AIModelAdminResponse,
    status_code=status.HTTP_201_CREATED,
)
def admin_add_model(
    payload: AIModelCreateRequest,
    request: Request,
    admin_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AIModelAdminResponse:
    try:
        entry = add_model(
            db,
            payload,
            admin_user=admin_user,
            ip_address=_client_ip(request),
        )
        return AIModelAdminResponse.model_validate(entry)
    except ModelConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ModelRuleError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/access-requests", response_model=AccessRequestListResponse)
def admin_list_access_requests(
    status_filter: Literal["pending", "approved", "rejected"] | None = Query(
        default=None, alias="status"
    ),
    search: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AccessRequestListResponse:
    rows, total, pending_count = list_access_requests(
        db,
        status_filter=status_filter,
        search=search,
        limit=limit,
        offset=offset,
    )
    return AccessRequestListResponse(
        items=[AccessRequestResponse.model_validate(row) for row in rows],
        total=total,
        pending_count=pending_count,
    )


@router.post(
    "/access-requests/{request_id}/approve",
    response_model=AccessRequestResponse,
)
def admin_approve_access_request(
    request_id: uuid.UUID,
    request: Request,
    admin_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AccessRequestResponse:
    try:
        entry = approve_access_request(
            db,
            request_id,
            admin_user=admin_user,
            ip_address=_client_ip(request),
        )
        return AccessRequestResponse.model_validate(entry)
    except AccessRequestNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AccessRequestStateError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/access-requests/{request_id}/reject",
    response_model=AccessRequestResponse,
)
def admin_reject_access_request(
    request_id: uuid.UUID,
    request: Request,
    payload: AccessRequestRejectRequest | None = None,
    admin_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AccessRequestResponse:
    try:
        entry = reject_access_request(
            db,
            request_id,
            rejection_reason=payload.rejection_reason if payload is not None else None,
            admin_user=admin_user,
            ip_address=_client_ip(request),
        )
        return AccessRequestResponse.model_validate(entry)
    except AccessRequestNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AccessRequestStateError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.patch("/models/{model_uuid}", response_model=AIModelAdminResponse)
def admin_update_model(
    model_uuid: uuid.UUID,
    payload: AIModelUpdateRequest,
    request: Request,
    admin_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AIModelAdminResponse:
    try:
        entry = update_model(
            db,
            model_uuid,
            payload,
            admin_user=admin_user,
            ip_address=_client_ip(request),
        )
        return AIModelAdminResponse.model_validate(entry)
    except ModelNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ModelRuleError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/access-requests", response_model=AccessRequestListResponse)
def admin_list_access_requests(
    status_filter: Literal["pending", "approved", "rejected"] | None = Query(
        default=None, alias="status"
    ),
    search: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AccessRequestListResponse:
    rows, total, pending_count = list_access_requests(
        db,
        status_filter=status_filter,
        search=search,
        limit=limit,
        offset=offset,
    )
    return AccessRequestListResponse(
        items=[AccessRequestResponse.model_validate(row) for row in rows],
        total=total,
        pending_count=pending_count,
    )


@router.post(
    "/access-requests/{request_id}/approve",
    response_model=AccessRequestResponse,
)
def admin_approve_access_request(
    request_id: uuid.UUID,
    request: Request,
    admin_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AccessRequestResponse:
    try:
        entry = approve_access_request(
            db,
            request_id,
            admin_user=admin_user,
            ip_address=_client_ip(request),
        )
        return AccessRequestResponse.model_validate(entry)
    except AccessRequestNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AccessRequestStateError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/access-requests/{request_id}/reject",
    response_model=AccessRequestResponse,
)
def admin_reject_access_request(
    request_id: uuid.UUID,
    request: Request,
    payload: AccessRequestRejectRequest | None = None,
    admin_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AccessRequestResponse:
    try:
        entry = reject_access_request(
            db,
            request_id,
            rejection_reason=payload.rejection_reason if payload is not None else None,
            admin_user=admin_user,
            ip_address=_client_ip(request),
        )
        return AccessRequestResponse.model_validate(entry)
    except AccessRequestNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AccessRequestStateError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.delete("/models/{model_uuid}", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_model(
    model_uuid: uuid.UUID,
    request: Request,
    admin_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> None:
    try:
        delete_model(
            db,
            model_uuid,
            admin_user=admin_user,
            ip_address=_client_ip(request),
        )
    except ModelNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ModelRuleError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/access-requests", response_model=AccessRequestListResponse)
def admin_list_access_requests(
    status_filter: Literal["pending", "approved", "rejected"] | None = Query(
        default=None, alias="status"
    ),
    search: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AccessRequestListResponse:
    rows, total, pending_count = list_access_requests(
        db,
        status_filter=status_filter,
        search=search,
        limit=limit,
        offset=offset,
    )
    return AccessRequestListResponse(
        items=[AccessRequestResponse.model_validate(row) for row in rows],
        total=total,
        pending_count=pending_count,
    )


@router.post(
    "/access-requests/{request_id}/approve",
    response_model=AccessRequestResponse,
)
def admin_approve_access_request(
    request_id: uuid.UUID,
    request: Request,
    admin_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AccessRequestResponse:
    try:
        entry = approve_access_request(
            db,
            request_id,
            admin_user=admin_user,
            ip_address=_client_ip(request),
        )
        return AccessRequestResponse.model_validate(entry)
    except AccessRequestNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AccessRequestStateError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/access-requests/{request_id}/reject",
    response_model=AccessRequestResponse,
)
def admin_reject_access_request(
    request_id: uuid.UUID,
    request: Request,
    payload: AccessRequestRejectRequest | None = None,
    admin_user: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> AccessRequestResponse:
    try:
        entry = reject_access_request(
            db,
            request_id,
            rejection_reason=payload.rejection_reason if payload is not None else None,
            admin_user=admin_user,
            ip_address=_client_ip(request),
        )
        return AccessRequestResponse.model_validate(entry)
    except AccessRequestNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AccessRequestStateError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
