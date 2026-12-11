import hmac
import logging
import secrets
from dataclasses import dataclass
from datetime import datetime, timezone
from urllib.parse import urlencode
import httpx
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from app.core.config import Settings
from app.core.security import generate_pkce_pair, sign_oauth_state_payload

logger = logging.getLogger(__name__)

GOOGLE_AUTHORIZATION_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
_VALID_GOOGLE_ISSUERS = {"https://accounts.google.com", "accounts.google.com"}


class GoogleOIDCError(RuntimeError):
    """Raised when Google OAuth code exchange or ID token verification fails."""


@dataclass(frozen=True)
class GoogleIdentity:
    """Verified Google identity extracted from a validated OIDC ID token."""

    sub: str
    email: str
    full_name: str


def build_google_authorization_url(settings: Settings) -> tuple[str, str]:
    """Generate OAuth state/nonce/PKCE, sign cookie payload, and build Google auth URL."""
    settings.validate_google_oidc_config()
    state = secrets.token_urlsafe(32)
    nonce = secrets.token_urlsafe(32)
    code_verifier, code_challenge = generate_pkce_pair()

    exp = datetime.now(timezone.utc).timestamp() + settings.google_oauth_state_ttl_seconds
    signed_state = sign_oauth_state_payload(
        {
            "state": state,
            "nonce": nonce,
            "code_verifier": code_verifier,
            "exp": exp,
        }
    )

    params = {
        "client_id": settings.google_client_id,
        "redirect_uri": settings.google_redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "nonce": nonce,
        "code_challenge": code_challenge,
        "code_challenge_method": "S256",
        "prompt": "select_account",
    }
    return f"{GOOGLE_AUTHORIZATION_ENDPOINT}?{urlencode(params)}", signed_state


def verify_google_id_token_claims(
    raw_id_token: str,
    *,
    client_id: str,
    expected_nonce: str,
) -> GoogleIdentity:
    """Cryptographically verify a Google ID token and validate all required OIDC claims."""
    try:
        claims = google_id_token.verify_oauth2_token(
            raw_id_token,
            google_requests.Request(),
            audience=client_id,
            clock_skew_in_seconds=10,
        )
    except Exception as exc:
        logger.warning("Google ID token verification failed: %s", type(exc).__name__)
        raise GoogleOIDCError("Invalid or expired Google ID token.") from exc

    if not isinstance(claims, dict):
        raise GoogleOIDCError("Malformed Google ID token claims.")

    issuer = claims.get("iss")
    if issuer not in _VALID_GOOGLE_ISSUERS:
        raise GoogleOIDCError("Invalid Google token issuer.")

    aud = claims.get("aud")
    if aud != client_id:
        raise GoogleOIDCError("Invalid Google token audience.")

    token_nonce = claims.get("nonce")
    if not isinstance(token_nonce, str) or not hmac.compare_digest(token_nonce, expected_nonce):
        raise GoogleOIDCError("Google token nonce mismatch.")

    if claims.get("email_verified") is not True:
        raise GoogleOIDCError("Google email address is not verified.")

    sub = claims.get("sub")
    email = claims.get("email")
    if not isinstance(sub, str) or not sub.strip():
        raise GoogleOIDCError("Google token is missing subject identifier.")
    if not isinstance(email, str) or not email.strip():
        raise GoogleOIDCError("Google token is missing verified email.")

    full_name = claims.get("name")
    clean_name = (
        full_name.strip()
        if isinstance(full_name, str) and full_name.strip()
        else email.strip().split("@", 1)[0]
    )

    return GoogleIdentity(
        sub=sub.strip(),
        email=email.strip().lower(),
        full_name=clean_name,
    )


async def exchange_code_and_verify_id_token(
    *,
    code: str,
    code_verifier: str,
    expected_nonce: str,
    settings: Settings,
    http_client: httpx.AsyncClient | None = None,
) -> GoogleIdentity:
    """Exchange authorization code for tokens and verify the returned Google ID token."""
    settings.validate_google_oidc_config()
    payload = {
        "code": code,
        "client_id": settings.google_client_id,
        "client_secret": settings.google_client_secret,
        "redirect_uri": settings.google_redirect_uri,
        "grant_type": "authorization_code",
        "code_verifier": code_verifier,
    }

    async def _post_token(client: httpx.AsyncClient) -> dict:
        try:
            resp = await client.post(GOOGLE_TOKEN_ENDPOINT, data=payload)
        except httpx.HTTPError as exc:
            raise GoogleOIDCError("Failed to contact Google token endpoint.") from exc
        if resp.status_code != 200:
            oauth_err = "unknown_error"
            try:
                err_body = resp.json()
                if isinstance(err_body, dict) and isinstance(err_body.get("error"), str):
                    oauth_err = err_body["error"]
            except ValueError:
                pass
            logger.warning(
                "Google token exchange failed with HTTP %d (%s)",
                resp.status_code,
                oauth_err,
            )
            raise GoogleOIDCError("Google authorization code exchange failed.")
        try:
            return resp.json()
        except ValueError as exc:
            raise GoogleOIDCError("Invalid JSON response from Google token endpoint.") from exc

    if http_client is not None:
        token_data = await _post_token(http_client)
    else:
        async with httpx.AsyncClient(timeout=10.0) as client:
            token_data = await _post_token(client)

    raw_id_token = token_data.get("id_token")
    if not isinstance(raw_id_token, str) or not raw_id_token.strip():
        raise GoogleOIDCError("Google token response did not include an ID token.")

    return verify_google_id_token_claims(
        raw_id_token,
        client_id=settings.google_client_id,
        expected_nonce=expected_nonce,
    )
