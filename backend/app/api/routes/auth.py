import hashlib
import hmac
import logging
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.core.config import get_settings
from app.core.security import (
    clear_oauth_state_cookie,
    clear_session_cookie,
    set_oauth_state_cookie,
    set_session_cookie,
    verify_oauth_state_payload,
)
from app.db.models import User
from app.db.session import get_db
from app.schemas.auth import AuthResponse, LoginRequest, RegisterRequest, UserResponse
from app.services.allowlist_service import record_auth_audit
from app.services.auth_service import (
    AllowlistDeniedError,
    EmailAlreadyExistsError,
    InvalidCredentialsError,
    authenticate_google_user,
    authenticate_user,
    register_user,
    revoke_session,
)
from app.services.google_oidc_service import (
    GoogleOIDCError,
    build_google_authorization_url,
    exchange_code_and_verify_id_token,
)
from app.services.rate_limit_service import _client_ip, rate_limit_auth

router = APIRouter(prefix="/auth", tags=["Authentication"])
logger = logging.getLogger(__name__)


@router.get(
    "/google/login",
    dependencies=[Depends(rate_limit_auth)],
    summary="Initiate Google OpenID Connect sign-in",
)
def google_login() -> RedirectResponse:
    """Redirect browser to Google OIDC consent screen with signed state, nonce, and PKCE."""
    settings = get_settings()
    try:
        auth_url, signed_state = build_google_authorization_url(settings)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(exc),
        ) from exc

    redirect = RedirectResponse(url=auth_url, status_code=status.HTTP_302_FOUND)
    set_oauth_state_cookie(redirect, signed_state)
    return redirect


@router.get(
    "/google/callback",
    dependencies=[Depends(rate_limit_auth)],
    summary="Handle Google OpenID Connect callback",
)
async def google_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    db: Session = Depends(get_db),
) -> RedirectResponse:
    """Validate OAuth state, exchange code, verify ID token, check allowlist, and issue session."""
    settings = get_settings()
    ip_address = _client_ip(request)

    def _error_redirect(error_code: str) -> RedirectResponse:
        resp = RedirectResponse(
            url=f"/?auth_error={error_code}",
            status_code=status.HTTP_302_FOUND,
        )
        clear_oauth_state_cookie(resp)
        return resp

    if error:
        return _error_redirect("oauth_cancelled")

    raw_state_cookie = request.cookies.get(settings.google_oauth_state_cookie_name)
    state_payload = verify_oauth_state_payload(raw_state_cookie or "")
    expected_state = state_payload.get("state") if state_payload else None
    expected_nonce = state_payload.get("nonce") if state_payload else None
    code_verifier = state_payload.get("code_verifier") if state_payload else None

    if (
        not code
        or not state
        or not isinstance(expected_state, str)
        or not isinstance(expected_nonce, str)
        or not isinstance(code_verifier, str)
        or not hmac.compare_digest(state, expected_state)
    ):
        record_auth_audit(
            db,
            email="unknown",
            event_type="login_failed_invalid_token",
            detail="Invalid or expired OAuth state",
            ip_address=ip_address,
        )
        db.commit()
        return _error_redirect("invalid_state")

    # Single-use OAuth state replay protection across instances
    state_digest = hashlib.sha256(state.encode("utf-8")).hexdigest()[:48]
    replay_expires = datetime.now(timezone.utc) + timedelta(
        seconds=settings.google_oauth_state_ttl_seconds + 60
    )
    consumed = db.execute(
        text(
            """
            INSERT INTO rate_limit_buckets (bucket_key, count, expires_at)
            VALUES (:bucket_key, 1, :expires_at)
            ON CONFLICT (bucket_key) DO NOTHING
            RETURNING bucket_key
            """
        ),
        {"bucket_key": f"oauth_state:{state_digest}", "expires_at": replay_expires},
    ).scalar_one_or_none()
    db.commit()
    if consumed is None:
        record_auth_audit(
            db,
            email="unknown",
            event_type="login_failed_invalid_token",
            detail="Replayed OAuth state rejected",
            ip_address=ip_address,
        )
        db.commit()
        return _error_redirect("invalid_state")

    try:
        identity = await exchange_code_and_verify_id_token(
            code=code,
            code_verifier=code_verifier,
            expected_nonce=expected_nonce,
            settings=settings,
        )
    except ValueError as exc:
        logger.error("Google OIDC configuration error during callback: %s", exc)
        return _error_redirect("config_error")
    except GoogleOIDCError as exc:
        logger.warning("Google OIDC verification failed: %s", exc)
        try:
            record_auth_audit(
                db,
                email="unknown",
                event_type="login_failed_invalid_token",
                detail="Google token exchange or ID token verification failed",
                ip_address=ip_address,
            )
            db.commit()
        except Exception as audit_exc:
            db.rollback()
            logger.warning("Failed to record OIDC audit event: %s", type(audit_exc).__name__)
        return _error_redirect("invalid_token")

    try:
        _user, raw_token = authenticate_google_user(
            db,
            email=identity.email,
            google_sub=identity.sub,
            full_name=identity.full_name,
            ip_address=ip_address,
        )
    except AllowlistDeniedError as exc:
        return _error_redirect(exc.error_code)

    redirect = RedirectResponse(url="/", status_code=status.HTTP_302_FOUND)
    clear_oauth_state_cookie(redirect)
    set_session_cookie(redirect, raw_token)
    return redirect


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_auth)],
    summary="Register a new user account (disabled when password auth is off)",
)
def register(
    payload: RegisterRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    if not get_settings().allow_password_auth:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Password registration is disabled. Please sign in with Google.",
        )

    try:
        user, raw_token = register_user(db, payload)
    except EmailAlreadyExistsError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    set_session_cookie(response, raw_token)
    return AuthResponse(
        user=UserResponse.model_validate(user),
        message="Account created successfully.",
    )


@router.post(
    "/login",
    response_model=AuthResponse,
    dependencies=[Depends(rate_limit_auth)],
    summary="Sign in with email and password (disabled when password auth is off)",
)
def login(
    payload: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    if not get_settings().allow_password_auth:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Password login is disabled. Please sign in with Google.",
        )

    try:
        user, raw_token = authenticate_user(db, payload.email, payload.password)
    except InvalidCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc

    set_session_cookie(response, raw_token)
    return AuthResponse(
        user=UserResponse.model_validate(user),
        message="Signed in successfully.",
    )


@router.post("/logout", summary="Sign out and revoke current session")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    cookie_name = get_settings().auth_cookie_name
    raw_token = request.cookies.get(cookie_name)
    if raw_token:
        revoke_session(db, raw_token, ip_address=_client_ip(request))
    clear_session_cookie(response)
    return {"message": "Signed out successfully."}


@router.get("/me", response_model=UserResponse, summary="Get current authenticated user")
def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.model_validate(current_user)
