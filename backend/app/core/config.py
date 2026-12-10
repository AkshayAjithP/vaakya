from functools import lru_cache
from typing import Annotated
from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    app_name: str = "Akshara Spudatha"
    app_version: str = "0.1.0"
    environment: str = "development"
    api_v1_prefix: str = "/api/v1"
    cors_origins: Annotated[list[str], NoDecode] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    max_input_length: int = 5000

    # OpenRouter AI Configuration (Phase 3)
    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_model: str = "openai/gpt-4o-mini"
    openrouter_timeout: float = 60.0
    openrouter_max_retries: int = 2
    use_mock_ai: bool = True

    # Database & Authentication (Phase 5)
    database_url: str = "postgresql+psycopg://akshay@localhost:5432/akshara_spudatha"
    auth_secret_key: str = "dev-insecure-secret-change-in-production"
    auth_cookie_name: str = "akshara_session"
    auth_cookie_secure: bool = False
    auth_session_expire_hours: int = 168

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    def validate_openrouter_config(self) -> None:
        """Validate required OpenRouter settings when real AI mode is enabled."""
        if self.use_mock_ai:
            return
        if not self.openrouter_api_key.strip():
            raise ValueError(
                "OPENROUTER_API_KEY is required when USE_MOCK_AI=false."
            )
        if not self.openrouter_model.strip():
            raise ValueError(
                "OPENROUTER_MODEL is required when USE_MOCK_AI=false."
            )
        if not self.openrouter_base_url.strip():
            raise ValueError(
                "OPENROUTER_BASE_URL is required when USE_MOCK_AI=false."
            )


@lru_cache
def get_settings() -> Settings:
    return Settings()
