from fastapi import APIRouter, Depends
from app.core.config import Settings, get_settings
from app.schemas.correction import HealthResponse

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse, summary="Service health check")
async def health_check(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Verify the backend service is running and report current operating mode."""
    return HealthResponse(
        status="ok",
        app_name=settings.app_name,
        version=settings.app_version,
        mode="mock" if settings.use_mock_ai else "ai",
    )
