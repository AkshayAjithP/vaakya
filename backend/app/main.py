from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from app.api.routes import (
    access_requests,
    admin,
    auth,
    correction,
    email,
    explanations,
    health,
    history,
    maintenance,
    models,
    preferences,
    saved,
    smart_reply,
    tone_analysis,
    transformations,
    translation,
    usage,
)
from app.core.config import get_settings
from app.core.csrf import CSRFOriginMiddleware
from app.db.session import dispose_engine


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    settings.validate_production_config()
    yield
    dispose_engine()


def _resolve_static_dir() -> Path | None:
    configured = get_settings().frontend_dist_dir.strip()
    if configured:
        path = Path(configured)
        if path.is_dir() and (path / "index.html").is_file():
            return path
    default_container_dir = Path("/app/static")
    if default_container_dir.is_dir() and (default_container_dir / "index.html").is_file():
        return default_container_dir
    return None


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="AI-powered Grammar Correction and Tone-Based Writing Assistant API",
        lifespan=lifespan,
    )

    app.add_middleware(CSRFOriginMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health.router, prefix=settings.api_v1_prefix)
    app.include_router(auth.router, prefix=settings.api_v1_prefix)
    app.include_router(access_requests.router, prefix=settings.api_v1_prefix)
    app.include_router(admin.router, prefix=settings.api_v1_prefix)
    app.include_router(correction.router, prefix=settings.api_v1_prefix)
    app.include_router(transformations.router, prefix=settings.api_v1_prefix)
    app.include_router(explanations.router, prefix=settings.api_v1_prefix)
    app.include_router(email.router, prefix=settings.api_v1_prefix)
    app.include_router(smart_reply.router, prefix=settings.api_v1_prefix)
    app.include_router(tone_analysis.router, prefix=settings.api_v1_prefix)
    app.include_router(translation.router, prefix=settings.api_v1_prefix)
    app.include_router(history.router, prefix=settings.api_v1_prefix)
    app.include_router(saved.router, prefix=settings.api_v1_prefix)
    app.include_router(preferences.router, prefix=settings.api_v1_prefix)
    app.include_router(models.router, prefix=settings.api_v1_prefix)
    app.include_router(usage.router, prefix=settings.api_v1_prefix)
    app.include_router(maintenance.router, prefix=settings.api_v1_prefix)

    @app.get("/health", tags=["Health"], include_in_schema=False)
    async def root_health() -> dict[str, str]:
        return {"status": "ok"}

    static_dir = _resolve_static_dir()
    if static_dir is not None:
        assets_dir = static_dir / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

        index_file = static_dir / "index.html"

        @app.get("/{full_path:path}", include_in_schema=False)
        async def serve_spa(full_path: str):
            if full_path.startswith("api/") or full_path == "api":
                raise HTTPException(status_code=404, detail="Not found")
            candidate = (static_dir / full_path).resolve()
            if (
                full_path
                and candidate.is_file()
                and static_dir.resolve() in candidate.parents
            ):
                return FileResponse(candidate)
            return FileResponse(index_file)
    else:
        @app.get("/", tags=["Root"])
        async def root() -> dict[str, str]:
            return {
                "app": settings.app_name,
                "version": settings.app_version,
                "docs": "/docs",
                "health": f"{settings.api_v1_prefix}/health",
            }

    return app


app = create_app()
