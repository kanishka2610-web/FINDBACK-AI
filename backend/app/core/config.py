import logging
import os
from functools import lru_cache
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger(__name__)


class Settings(BaseSettings):
    """Typed backend runtime settings loaded from environment variables."""

    app_name: str = "FindBack AI API"
    environment: str = "development"
    api_v1_prefix: str = "/api/v1"
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    firebase_service_account_path: str = ""
    firebase_service_account_json: str = ""
    firebase_project_id: str = ""
    firebase_storage_bucket: str = ""
    enable_firebase_storage: bool = False
    local_upload_dir: str = "uploads"
    max_upload_image_mb: int = 5

    # AI Intelligence Layer (backend-only)
    gemini_api_key: str = Field(default="", repr=False)
    gemini_model: str = "gemini-2.5-flash"
    gemini_embedding_model: str = "text-embedding-004"
    clip_model_name: str = "openai/clip-vit-base-patch32"
    enable_local_clip: bool = False
    ai_timeout_seconds: float = 12.0
    ai_max_retries: int = 2

    # Protected verification HMAC secret (backend-only)
    verification_hmac_secret: str = Field(default="dev-only-change-in-production", repr=False)

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @property
    def cors_origins(self) -> list[str]:
        origins = [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]
        for env_key in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
            host = os.environ.get(env_key, "").strip().removeprefix("https://").removeprefix("http://")
            if host:
                origin = f"https://{host}"
                if origin not in origins:
                    origins.append(origin)
        return origins


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if (
        settings.environment.lower() == "production"
        and settings.verification_hmac_secret == "dev-only-change-in-production"
    ):
        logger.warning(
            "VERIFICATION_HMAC_SECRET is using the default dev placeholder in production; "
            "set a strong secret in environment variables."
        )
    return settings
