from fastapi import APIRouter, BackgroundTasks, Depends, Request, status
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.db.session import get_db
from app.schemas.access_requests import (
    AccessRequestSubmitRequest,
    AccessRequestSubmitResponse,
)
from app.services.access_request_service import submit_access_request
from app.services.notification_service import (
    build_admin_requests_url,
    resolve_admin_notification_recipients,
    send_access_request_notification,
)
from app.services.rate_limit_service import _client_ip, rate_limit_auth

router = APIRouter(prefix="/access-requests", tags=["Access Requests"])

_GENERIC_SUBMIT_MESSAGE = (
    "Your access request has been received. If approved, you will be notified."
)


@router.post(
    "",
    response_model=AccessRequestSubmitResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Submit a self-service access request",
)
def create_access_request(
    payload: AccessRequestSubmitRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    _rate: None = Depends(rate_limit_auth),
    db: Session = Depends(get_db),
) -> AccessRequestSubmitResponse:
    entry, created_new = submit_access_request(
        db,
        email=payload.email,
        ip_address=_client_ip(request),
    )
    if created_new and entry is not None:
        settings = get_settings()
        recipients = resolve_admin_notification_recipients(db, settings)
        admin_url = build_admin_requests_url(str(request.base_url), settings)
        background_tasks.add_task(
            send_access_request_notification,
            recipients=recipients,
            requested_email=entry.email,
            requested_at_iso=entry.requested_at.isoformat(),
            admin_url=admin_url,
            api_key=settings.resend_api_key,
            sender=settings.access_request_notification_from,
        )

    return AccessRequestSubmitResponse(message=_GENERIC_SUBMIT_MESSAGE)
