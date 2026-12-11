import html
import logging
import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.config import Settings
from app.db.models import ApprovedUser

logger = logging.getLogger(__name__)

RESEND_EMAILS_URL = "https://api.resend.com/emails"


def resolve_admin_notification_recipients(
    db: Session,
    settings: Settings,
) -> list[str]:
    """Resolve recipient emails from explicit override or active admin allowlist rows."""
    configured = settings.parsed_notification_emails
    if configured:
        return configured

    rows = db.scalars(
        select(ApprovedUser.email)
        .where(
            ApprovedUser.is_active.is_(True),
            ApprovedUser.is_admin.is_(True),
        )
        .order_by(ApprovedUser.email.asc())
    ).all()
    return [email.strip().lower() for email in rows if email and email.strip()]


def build_admin_requests_url(request_base_url: str, settings: Settings) -> str:
    """Build the URL pointing admins to the Requested Entries section."""
    base = (settings.app_public_url.strip() or request_base_url).rstrip("/")
    return f"{base}/?admin_tab=requests"


def send_access_request_notification(
    *,
    recipients: list[str],
    requested_email: str,
    requested_at_iso: str,
    admin_url: str,
    api_key: str,
    sender: str,
) -> None:
    """Send a Resend notification email to administrators without reusing DB sessions."""
    clean_key = api_key.strip()
    clean_sender = sender.strip()
    if not clean_key or not clean_sender:
        logger.warning(
            "Access request email notification skipped: RESEND_API_KEY or "
            "ACCESS_REQUEST_NOTIFICATION_FROM is not configured."
        )
        return

    if not recipients:
        logger.warning(
            "Access request email notification skipped: no administrator recipients found."
        )
        return

    safe_email = html.escape(requested_email)
    safe_time = html.escape(requested_at_iso)
    safe_url = html.escape(admin_url, quote=True)

    payload = {
        "from": clean_sender,
        "to": recipients,
        "subject": f"Vaakya access request: {requested_email}",
        "text": (
            f"A new Vaakya access request has been submitted.\n\n"
            f"Email: {requested_email}\n"
            f"Submitted at: {requested_at_iso}\n"
            f"Review in Admin Dashboard: {admin_url}\n"
        ),
        "html": (
            "<p>A new <strong>Vaakya</strong> access request has been submitted.</p>"
            f"<p><strong>Email:</strong> {safe_email}<br/>"
            f"<strong>Submitted at:</strong> {safe_time}</p>"
            f'<p><a href="{safe_url}">Review Requested Entries in Admin Dashboard</a></p>'
        ),
    }

    try:
        with httpx.Client(timeout=10.0) as client:
            response = client.post(
                RESEND_EMAILS_URL,
                headers={
                    "Authorization": f"Bearer {clean_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
        if response.status_code >= 400:
            logger.warning(
                "Access request email notification failed with HTTP %d.",
                response.status_code,
            )
    except Exception as exc:
        logger.warning(
            "Access request email notification failed: %s",
            type(exc).__name__,
        )
