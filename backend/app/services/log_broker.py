"""In-memory log broker with durable PostgreSQL persistence (Remediation Phase 2).

Deploy stdout is buffered in-process for low-latency WebSocket streaming and
appended to ``deployments.log_text`` so historical logs survive API restarts.
"""
from __future__ import annotations

import threading
from dataclasses import dataclass, field
from uuid import UUID

from app.core.database import SessionLocal
from app.core.redaction import redact
from app.models.deployment import Deployment

_TERMINAL_STATUSES = frozenset({"Success", "Failed", "Rolled Back"})


@dataclass
class DeploymentLog:
    lines: list[str] = field(default_factory=list)
    finished: bool = False
    status: str = "Pending"
    lock: threading.Lock = field(default_factory=threading.Lock)


class LogBroker:
    def __init__(self) -> None:
        self._store: dict[str, DeploymentLog] = {}
        self._guard = threading.Lock()

    def create(self, deployment_id: str) -> DeploymentLog:
        with self._guard:
            if deployment_id in self._store:
                return self._store[deployment_id]
            log = self._load_from_db(deployment_id) or DeploymentLog()
            self._store[deployment_id] = log
            return log

    def get(self, deployment_id: str) -> DeploymentLog | None:
        with self._guard:
            if deployment_id in self._store:
                return self._store[deployment_id]
            log = self._load_from_db(deployment_id)
            if log is not None:
                self._store[deployment_id] = log
            return log

    def append(self, deployment_id: str, line: str) -> None:
        safe = redact(line.replace("\x00", ""))
        log = self.get(deployment_id)
        if log is None:
            log = self.create(deployment_id)
        with log.lock:
            log.lines.append(safe)
        self._persist_append(deployment_id, safe)

    def finish(self, deployment_id: str, status: str) -> None:
        log = self.get(deployment_id)
        if log is not None:
            with log.lock:
                log.status = status
                log.finished = True

    def snapshot(self, deployment_id: str, start: int) -> tuple[list[str], int, bool, str]:
        """Return (new lines since ``start``, total line count, finished, status)."""
        log = self.get(deployment_id)
        if log is None:
            return [], start, True, "Unknown"
        with log.lock:
            return log.lines[start:], len(log.lines), log.finished, log.status

    def get_persisted_lines(self, deployment_id: str) -> list[str]:
        db = SessionLocal()
        try:
            dep = self._fetch_deployment(db, deployment_id)
            if dep is None or not dep.log_text:
                return []
            return dep.log_text.splitlines()
        finally:
            db.close()

    def _load_from_db(self, deployment_id: str) -> DeploymentLog | None:
        db = SessionLocal()
        try:
            dep = self._fetch_deployment(db, deployment_id)
            if dep is None:
                return None
            log = DeploymentLog()
            if dep.log_text:
                log.lines = dep.log_text.splitlines()
            log.status = dep.status
            log.finished = dep.status in _TERMINAL_STATUSES
            return log
        finally:
            db.close()

    def _persist_append(self, deployment_id: str, line: str) -> None:
        db = SessionLocal()
        try:
            dep = self._fetch_deployment(db, deployment_id)
            if dep is None:
                return
            dep.log_text = f"{dep.log_text}\n{line}" if dep.log_text else line
            db.add(dep)
            db.commit()
        finally:
            db.close()

    @staticmethod
    def _fetch_deployment(db, deployment_id: str) -> Deployment | None:
        try:
            dep_uuid = UUID(deployment_id)
        except ValueError:
            return None
        return db.query(Deployment).filter(Deployment.id == dep_uuid).first()


log_broker = LogBroker()
