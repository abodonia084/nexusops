from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from app.config import settings
from app.core.database import engine
from app.core.middleware import SecurityHeadersMiddleware
from app.core.rate_limit import limiter
from app.core.csrf import CSRFMiddleware
from app.api.v1.auth import router as auth_router
from app.api.v1.servers import router as servers_router
from app.api.v1.applications import router as applications_router
from app.api.v1.secrets import router as secrets_router
from app.api.v1.deployments import router as deployments_router
from app.api.v1.docker import router as docker_router
from app.api.v1.alerts import router as alerts_router
from app.api.v1.monitoring import router as monitoring_router
from app.api.v1.backups import router as backups_router
from app.api.v1.audit import router as audit_router
from app.api.v1.users import router as users_router
from app.api.v1.dashboard import router as dashboard_router
from app.services.alert_scheduler import start_alert_scheduler, stop_alert_scheduler
from app.services.backup_scheduler import start_backup_scheduler, stop_backup_scheduler


@asynccontextmanager
async def lifespan(app: FastAPI):
    start_alert_scheduler()
    start_backup_scheduler()
    yield
    stop_backup_scheduler()
    stop_alert_scheduler()


app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    lifespan=lifespan,
)
app.state.limiter = limiter


@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded):
    return JSONResponse(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        content={"detail": "Rate limit exceeded. Try again later."},
    )


app.add_middleware(SlowAPIMiddleware)
app.add_middleware(CSRFMiddleware)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
)

app.include_router(auth_router, prefix=settings.API_V1_STR)
app.include_router(servers_router, prefix=settings.API_V1_STR)
app.include_router(applications_router, prefix=settings.API_V1_STR)
app.include_router(secrets_router, prefix=settings.API_V1_STR)
app.include_router(deployments_router, prefix=settings.API_V1_STR)
app.include_router(docker_router, prefix=settings.API_V1_STR)
app.include_router(alerts_router, prefix=settings.API_V1_STR)
app.include_router(monitoring_router, prefix=settings.API_V1_STR)
app.include_router(backups_router, prefix=settings.API_V1_STR)
app.include_router(audit_router, prefix=settings.API_V1_STR)
app.include_router(users_router, prefix=settings.API_V1_STR)
app.include_router(dashboard_router, prefix=settings.API_V1_STR)


@app.get("/", tags=["System"])
def root():
    if settings.SERVE_FRONTEND and frontend_dist_path and frontend_dist_path.exists():
        index_path = frontend_dist_path / "index.html"
        if index_path.exists():
            return FileResponse(index_path)
    return {
        "status": "Online",
        "message": "Welcome to NexusOps Platform API Engine",
        "docs": "/docs",
    }


@app.get(f"{settings.API_V1_STR}/health", tags=["System"])
def health_check():
    """Liveness probe — process is running."""
    return {"status": "Healthy", "service": settings.PROJECT_NAME}


@app.get(f"{settings.API_V1_STR}/ready", tags=["System"])
def readiness_check():
    """Readiness probe — dependencies (database) are reachable."""
    db_status = "Unhealthy"
    db_details = None
    try:
        with engine.connect() as conn:
            result = conn.execute(text("SELECT version();"))
            db_details = result.scalar()
            db_status = "Healthy"
    except Exception as exc:
        db_details = str(exc)

    payload = {
        "status": "Healthy" if db_status == "Healthy" else "Degraded",
        "database": db_status,
        "database_details": db_details,
    }
    if db_status != "Healthy":
        return JSONResponse(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, content=payload)
    return payload


@app.get(f"{settings.API_V1_STR}/metrics/prometheus", tags=["System"])
def prometheus_metrics():
    """Minimal Prometheus scrape endpoint (Remediation Phase 6)."""
    db_up = 0
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            db_up = 1
    except Exception:
        db_up = 0

    lines = [
        "# HELP nexusops_up API process is running (1=up)",
        "# TYPE nexusops_up gauge",
        "nexusops_up 1",
        "# HELP nexusops_db_up PostgreSQL reachable from API",
        "# TYPE nexusops_db_up gauge",
        f"nexusops_db_up {db_up}",
    ]
    return PlainTextResponse("\n".join(lines) + "\n", media_type="text/plain; version=0.0.4")


frontend_dist_path = settings.frontend_dist_path()
if settings.SERVE_FRONTEND and frontend_dist_path and frontend_dist_path.exists():
    app.mount("/", StaticFiles(directory=frontend_dist_path, html=True), name="frontend")
