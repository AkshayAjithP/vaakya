from urllib.parse import urlparse
from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse
from app.core.config import get_settings

_UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


def _extract_origin(url: str) -> str:
    parsed = urlparse(url)
    if not parsed.scheme or not parsed.netloc:
        return ""
    return f"{parsed.scheme}://{parsed.netloc}".lower()


class CSRFOriginMiddleware(BaseHTTPMiddleware):
    """Reject state-changing browser requests from untrusted or missing Origin/Referer headers."""

    async def dispatch(self, request: Request, call_next):
        if request.method in _UNSAFE_METHODS and request.url.path.startswith("/api/"):
            settings = get_settings()
            allowed = {o.lower().rstrip("/") for o in settings.cors_origins}
            host = request.headers.get("host")
            if host:
                allowed.add(f"{request.url.scheme}://{host}".lower())
                allowed.add(f"https://{host}".lower())

            origin = request.headers.get("origin")
            referer = request.headers.get("referer")
            has_session_cookie = settings.auth_cookie_name in request.cookies

            if origin:
                if origin.lower().rstrip("/") not in allowed:
                    return JSONResponse(
                        status_code=403,
                        content={"detail": "Untrusted request origin."},
                    )
            elif referer and has_session_cookie:
                ref_origin = _extract_origin(referer)
                if not ref_origin or ref_origin not in allowed:
                    return JSONResponse(
                        status_code=403,
                        content={"detail": "Untrusted request referer."},
                    )
            elif settings.is_production and has_session_cookie:
                return JSONResponse(
                    status_code=403,
                    content={"detail": "Missing Origin or Referer header."},
                )

        return await call_next(request)
