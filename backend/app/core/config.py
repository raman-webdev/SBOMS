from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore", case_sensitive=False
    )

    project_name: str = "SBOMS API"
    environment: str = "development"
    api_v1_prefix: str = "/api/v1"

    secret_key: str = Field(min_length=32)
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 120

    database_url: str = "postgresql+psycopg2://sboms@127.0.0.1:5432/sboms"
    redis_url: str = "redis://127.0.0.1:6379/0"
    cache_enabled: bool = True
    cache_ttl_seconds: int = 60

    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    log_level: str = "INFO"

    seed_admin_email: str = "admin@sboms.com"
    seed_admin_password: str = "Admin123!"
    seed_customer_email: str = "customer@sboms.com"
    seed_customer_password: str = "Customer123!"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
