from pathlib import Path
from typing import Optional
from pydantic_settings import BaseSettings
from pydantic import model_validator

from app.core.secrets_loader import validate_production_secrets


class Settings(BaseSettings):
    PROJECT_NAME: str = "NexusOps Infrastructure Platform API"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = "development"

    # Security configs
    SECRET_KEY: str = "supersecretdevelopmentkeythatisverylongandsecure"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # Phase 10 — CORS (comma-separated origins; required when credentials=True)
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Phase 10 — rate limiting (disable locally via RATE_LIMIT_ENABLED=false)
    RATE_LIMIT_ENABLED: bool = True
    LOGIN_RATE_LIMIT: str = "10/minute"
    AUTHENTICATED_RATE_LIMIT: str = "120/minute"

    # Remediation Phase 2 — alert scheduler + backup retention
    ALERT_SCHEDULER_ENABLED: bool = True
    ALERT_EVAL_INTERVAL_SECONDS: int = 60
    BACKUP_RETENTION_DAYS: int = 30
    BACKUP_RETENTION_ENABLED: bool = True
    BACKUP_RETENTION_INTERVAL_HOURS: int = 24

    # Remediation Phase 5 — file-mounted secrets (K8s/Vault Agent pattern)
    SECRETS_DIR: Optional[str] = None

    # Remediation Phase 6 — HashiCorp Vault KV v2 HTTP fetch at startup
    VAULT_ADDR: Optional[str] = None
    VAULT_TOKEN: Optional[str] = None
    VAULT_KV_PATH: Optional[str] = None

    # Remediation Phase 6 — optional S3 offsite backup replication
    BACKUP_S3_ENABLED: bool = False
    BACKUP_S3_BUCKET: Optional[str] = None
    BACKUP_S3_PREFIX: str = "nexusops-backups"
    BACKUP_S3_SSE: Optional[str] = "AES256"
    BACKUP_S3_DELETE_ON_EXPIRE: bool = True
    AWS_ACCESS_KEY_ID: Optional[str] = None
    AWS_SECRET_ACCESS_KEY: Optional[str] = None
    AWS_REGION: Optional[str] = None
    BACKUP_S3_ENDPOINT_URL: Optional[str] = None

    # Remediation Phase 5 — private git clone token (HTTPS repos only; never log)
    GIT_CREDENTIALS_TOKEN: Optional[str] = None

    # Local-first deploy — build on operator machine, upload artifact via SFTP
    DEPLOY_WORKSPACE_DIR: Optional[str] = None
    LOCAL_DOCKER_ENABLED: bool = True
    GIT_EXECUTABLE: str = "git"
    DOCKER_EXECUTABLE: str = "docker"
    # Set false for internal Git servers with self-signed TLS (development only)
    GIT_SSL_VERIFY: bool = True

    # Remediation Phase 5 — honor X-Forwarded-For behind reverse proxy
    TRUST_PROXY_HEADERS: bool = False

    # Phase 10 — optional HttpOnly cookie auth (Bearer remains default)
    USE_HTTPONLY_COOKIES: bool = False

    # Remediation Phase 1 — SSH host-key trust-on-first-use (must be false in production)
    SSH_TRUST_ON_FIRST_USE: bool = True

    # Optional packaged distribution mode — serve the built frontend from the API
    SERVE_FRONTEND: bool = False
    FRONTEND_DIST_DIR: Optional[str] = None

    # Password for the four local demo users (see scripts/seed_users.py); unset = not seeded
    SEED_USER_PASSWORD: Optional[str] = None

    # AES Encryption Master Key for secrets (must be 32 bytes when decoded or padded)
    AES_MASTER_KEY: str = "tempmasterkeyforsecretsencryptions"

    # Phase 7 — notification webhook URLs (never commit real values)
    SLACK_WEBHOOK_URL: Optional[str] = None
    TEAMS_WEBHOOK_URL: Optional[str] = None
    EMAIL_WEBHOOK_URL: Optional[str] = None

    # Database Configs
    POSTGRES_SERVER: str = "localhost"
    POSTGRES_PORT: str = "5433"
    POSTGRES_USER: str = "postgres"
    POSTGRES_PASSWORD: str = "postgres"
    POSTGRES_DB: str = "nexusops"
    DATABASE_URL: Optional[str] = None

    @model_validator(mode="after")
    def load_file_secrets(self) -> "Settings":
        from app.core.secrets_loader import apply_external_secrets_to_settings

        apply_external_secrets_to_settings(self)
        return self

    @model_validator(mode="after")
    def assemble_db_connection(self) -> "Settings":
        if not self.DATABASE_URL:
            self.DATABASE_URL = (
                f"postgresql://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}"
                f"@{self.POSTGRES_SERVER}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
            )
        return self

    @model_validator(mode="after")
    def enforce_production_hardening(self) -> "Settings":
        validate_production_secrets(
            environment=self.ENVIRONMENT,
            secret_key=self.SECRET_KEY,
            aes_master_key=self.AES_MASTER_KEY,
            postgres_password=self.POSTGRES_PASSWORD,
            cors_origins=self.CORS_ORIGINS,
            ssh_trust_on_first_use=self.SSH_TRUST_ON_FIRST_USE,
        )
        return self

    class Config:
        case_sensitive = True
        env_file = ".env"
        env_file_encoding = "utf-8"

    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    def frontend_dist_path(self) -> Optional[Path]:
        if not self.FRONTEND_DIST_DIR:
            return None
        from app.core.runtime_paths import app_runtime_root

        candidate = Path(self.FRONTEND_DIST_DIR).expanduser()
        if candidate.is_absolute():
            return candidate.resolve()
        return (app_runtime_root() / candidate).resolve()


settings = Settings()
