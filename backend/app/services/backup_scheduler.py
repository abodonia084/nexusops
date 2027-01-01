"""Periodic backup retention cleanup (Remediation Phase 5)."""
from __future__ import annotations

import logging

from apscheduler.schedulers.background import BackgroundScheduler

from app.config import settings
from app.services import backup_service

logger = logging.getLogger(__name__)

_scheduler: BackgroundScheduler | None = None


def _purge_job() -> None:
    try:
        removed = backup_service.purge_expired_backups(delete_remote=True)
        if removed:
            logger.info("Purged %s expired backup record(s).", removed)
    except Exception as exc:
        logger.warning("Backup retention purge failed: %s", exc)


def start_backup_scheduler() -> None:
    global _scheduler
    if not settings.BACKUP_RETENTION_ENABLED:
        return
    if _scheduler is not None:
        return
    _scheduler = BackgroundScheduler()
    interval_hours = max(1, settings.BACKUP_RETENTION_INTERVAL_HOURS)
    _scheduler.add_job(_purge_job, "interval", hours=interval_hours, id="backup_retention")
    _scheduler.start()
    logger.info("Backup retention scheduler started (every %sh).", interval_hours)


def stop_backup_scheduler() -> None:
    global _scheduler
    if _scheduler is not None:
        _scheduler.shutdown(wait=False)
        _scheduler = None
