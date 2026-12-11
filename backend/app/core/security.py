import base64
import hashlib
import hmac
import json
import secrets
from datetime import datetime, timedelta, timezone
from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from cryptography.fernet import Fernet, InvalidToken
from fastapi import Response
from app.core.config import get_settings

_password_hasher = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=4,
    hash_len=32,
    salt_len=16,
    type=Type.ID,
)


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against an Argon2id hash."""
    try:
        return _password_hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def generate_session_token() -> str:
    """Generate a cryptographically random opaque session token."""
    return secrets.token_urlsafe(32)


def hash_session_token(raw_token: str) -> str:
    """Compute keyed HMAC-SHA256 digest of a session token for DB storage."""
    secret = get_settings().auth_secret_key.encode("utf-8")
    return hmac.new(secret, raw_token.encode("utf-8"), hashlib.sha256).hexdigest()


def session_expiry() -> datetime:
    hours = get_settings().auth_session_expire_hours
    return datetime.now(timezone.utc) + timedelta(hours=hours)


def set_session_cookie(response: Response, raw_token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=settings.auth_cookie_name,
        value=raw_token,
        httponly=True,
        samesite="lax",
        secure=settings.auth_cookie_secure,
        max_age=settings.auth_session_expire_hours * 3600,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        key=settings.auth_cookie_name,
        httponly=True,
        samesite="lax",
        secure=settings.auth_cookie_secure,
        path="/",
    )


def generate_pkce_pair() -> tuple[str, str]:
    """Generate a PKCE code_verifier and S256 code_challenge."""
    code_verifier = secrets.token_urlsafe(48)
    digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
    code_challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return code_verifier, code_challenge


def _oauth_state_fernet() -> Fernet:
    """Derive a deterministic Fernet AEAD key from AUTH_SECRET_KEY for OAuth state cookies."""
    secret = get_settings().auth_secret_key.encode("utf-8")
    digest = hashlib.sha256(b"akshara-oauth-state:" + secret).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def sign_oauth_state_payload(payload: dict) -> str:
    """Encrypt and authenticate an OAuth state payload (AEAD via Fernet)."""
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    return _oauth_state_fernet().encrypt(raw).decode("ascii")


def verify_oauth_state_payload(token: str) -> dict | None:
    """Decrypt, authenticate, and validate expiration of an OAuth state cookie."""
    if not token:
        return None
    try:
        decrypted = _oauth_state_fernet().decrypt(token.encode("ascii"))
        payload = json.loads(decrypted.decode("utf-8"))
    except (InvalidToken, ValueError, json.JSONDecodeError, UnicodeDecodeError):
        return None
    if not isinstance(payload, dict):
        return None
    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or exp <= datetime.now(timezone.utc).timestamp():
        return None
    return payload


def set_oauth_state_cookie(response: Response, signed_value: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=settings.google_oauth_state_cookie_name,
        value=signed_value,
        httponly=True,
        samesite="lax",
        secure=settings.auth_cookie_secure,
        max_age=settings.google_oauth_state_ttl_seconds,
        path=f"{settings.api_v1_prefix}/auth/google",
    )


def clear_oauth_state_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        key=settings.google_oauth_state_cookie_name,
        httponly=True,
        samesite="lax",
        secure=settings.auth_cookie_secure,
        path=f"{settings.api_v1_prefix}/auth/google",
    )
