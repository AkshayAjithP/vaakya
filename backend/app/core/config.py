from functools import lru_cache
from typing import Annotated
from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

_INSECURE_SECRET_MARKERS = {
    "dev-insecure-secret-change-in-production",
    "change-me-to-a-long-random-secret-in-production",
    "dev-akshara-spudatha-local-secret-key-change-in-prod",
}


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
    frontend_dist_dir: str = ""

    # OpenRouter AI Configuration
    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_model: str = "openai/gpt-4o-mini"
    openrouter_timeout: float = 60.0
    openrouter_max_retries: int = 2
    use_mock_ai: bool = True

    # Database & Pooling (Neon PostgreSQL + Cloud Run)
    database_url: str = "postgresql+psycopg://akshay@localhost:5432/akshara_spudatha"
    db_pool_size: int = 5
    db_max_overflow: int = 5
    db_pool_recycle: int = 300
    db_pool_timeout: int = 30
    db_sslmode: str = ""

    # Authentication & Session Security
    auth_secret_key: str = "dev-insecure-secret-change-in-production"
    auth_cookie_name: str = "akshara_session"
    auth_cookie_secure: bool = False
    auth_session_expire_hours: int = 168
    allow_password_auth: bool = False
    admin_bootstrap_email: str = ""

    # Google OpenID Connect
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://127.0.0.1:8000/api/v1/auth/google/callback"
    google_oauth_state_cookie_name: str = "akshara_oauth_state"
    google_oauth_state_ttl_seconds: int = 300

    # Shared Rate Limiting & Maintenance
    rate_limit_enabled: bool = True
    rate_limit_auth_per_minute: int = 15
    rate_limit_ai_per_minute: int = 30
    scheduler_secret: str = ""

    # Admin Access Request Notifications (Resend HTTP API)
    resend_api_key: str = ""
    access_request_notification_from: str = ""
    access_request_notification_emails: str = ""
    app_public_url: str = ""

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

    @field_validator(
        "google_client_id",
        "google_client_secret",
        "google_redirect_uri",
        mode="before",
    )
    @classmethod
    def strip_oauth_strings(cls, value: str) -> str:
        return value.strip() if isinstance(value, str) else value

    @property
    def is_production(self) -> bool:
        return self.environment.strip().lower() == "production"

    @property
    def normalized_admin_bootstrap_email(self) -> str | None:
        cleaned = self.admin_bootstrap_email.strip().lower()
        return cleaned or None

    @property
    def parsed_notification_emails(self) -> list[str]:
        return [
            email.strip().lower()
            for email in self.access_request_notification_emails.split(",")
            if email.strip()
        ]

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

    def validate_production_config(self) -> None:
        """Fail fast on insecure or incomplete configuration in production."""
        if not self.is_production:
            return

        secret = self.auth_secret_key.strip()
        if len(secret) < 32 or secret in _INSECURE_SECRET_MARKERS:
            raise ValueError(
                "AUTH_SECRET_KEY must be a strong secret (>= 32 chars) in production."
            )
        if not self.auth_cookie_secure:
            raise ValueError(
                "AUTH_COOKIE_SECURE must be true in production."
            )
        if not self.database_url.strip() or "localhost" in self.database_url:
            raise ValueError(
                "DATABASE_URL must point to the production PostgreSQL instance."
            )
        if self.allow_password_auth:
            raise ValueError(
                "ALLOW_PASSWORD_AUTH must be false in production."
            )
        self.validate_openrouter_config()

    def validate_google_oidc_config(self) -> None:
        """Validate required Google OIDC settings before initiating or completing OAuth."""
        if not self.google_client_id.strip():
            raise ValueError("GOOGLE_CLIENT_ID is required for Google Sign-In.")
        if not self.google_client_secret.strip():
            raise ValueError("GOOGLE_CLIENT_SECRET is required for Google Sign-In.")
        if not self.google_redirect_uri.strip():
            raise ValueError("GOOGLE_REDIRECT_URI is required for Google Sign-In.")


@lru_cache
def get_settings() -> Settings:
    return Settings()
