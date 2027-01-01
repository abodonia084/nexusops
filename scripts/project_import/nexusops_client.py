"""Shared NexusOps REST client for project-import CLI tools."""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any

DEFAULT_API = os.getenv("NEXUSOPS_API_BASE", "http://127.0.0.1:8000/api/v1").rstrip("/")
DEFAULT_USER = os.getenv("NEXUSOPS_USERNAME", "admin@nexusops.internal")
DEFAULT_PASS = os.getenv("NEXUSOPS_PASSWORD", "AdminPass123!")


class NexusOpsClient:
    def __init__(
        self,
        api_base: str | None = None,
        username: str | None = None,
        password: str | None = None,
    ) -> None:
        self.api_base = (api_base or DEFAULT_API).rstrip("/")
        self.username = username or DEFAULT_USER
        self.password = password or DEFAULT_PASS
        self._token: str | None = None

    def _request(
        self,
        method: str,
        path: str,
        body: dict | None = None,
        *,
        auth: bool = True,
    ) -> tuple[int, Any]:
        url = f"{self.api_base}{path}"
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {"Content-Type": "application/json"}
        if auth and self._token:
            headers["Authorization"] = f"Bearer {self._token}"
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, json.loads(raw) if raw else {}
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", errors="replace")
            try:
                return exc.code, json.loads(raw)
            except json.JSONDecodeError:
                return exc.code, raw

    def login(self) -> str:
        code, data = self._request(
            "POST",
            "/auth/login",
            {"username": self.username, "password": self.password},
            auth=False,
        )
        if code != 200:
            raise RuntimeError(f"Login failed ({code}): {data}")
        token = data.get("accessToken") or data.get("access_token")
        if not token:
            raise RuntimeError("Login response missing access token")
        self._token = token
        return token

    def ensure_token(self) -> str:
        if not self._token:
            return self.login()
        return self._token

    def get_applications(self) -> list[dict]:
        self.ensure_token()
        code, data = self._request("GET", "/applications")
        if code != 200:
            raise RuntimeError(f"List applications failed ({code}): {data}")
        return data.get("applications", [])

    def get_servers(self) -> list[dict]:
        self.ensure_token()
        code, data = self._request("GET", "/servers")
        if code != 200:
            raise RuntimeError(f"List servers failed ({code}): {data}")
        return data.get("servers", [])

    def find_application(self, name: str) -> dict | None:
        return next((a for a in self.get_applications() if a.get("name") == name), None)

    def find_server(self, name: str) -> dict | None:
        return next((s for s in self.get_servers() if s.get("name") == name), None)

    def upsert_application(self, payload: dict, *, name: str) -> str:
        self.ensure_token()
        existing = self.find_application(name)
        if existing:
            app_id = str(existing["id"])
            update = {k: v for k, v in payload.items() if k != "name"}
            code, data = self._request("PUT", f"/applications/{app_id}", update)
            if code != 200:
                raise RuntimeError(f"Update application failed ({code}): {data}")
            return app_id
        code, data = self._request("POST", "/applications", payload)
        if code not in (200, 201):
            raise RuntimeError(f"Create application failed ({code}): {data}")
        return str(data["id"])

    def upsert_server(self, payload: dict, *, name: str, ssh_key_path: str | None = None) -> str:
        self.ensure_token()
        existing = self.find_server(name)
        if existing:
            return str(existing["id"])
        body = dict(payload)
        if ssh_key_path:
            from pathlib import Path

            body["sshPrivateKey"] = Path(ssh_key_path).read_text(encoding="utf-8")
        elif "sshPrivateKey" not in body:
            from pathlib import Path

            key = os.getenv("NEXUSOPS_SSH_KEY_PATH")
            if key and Path(key).is_file():
                body["sshPrivateKey"] = Path(key).read_text(encoding="utf-8")
            else:
                for candidate in [
                    Path.home() / ".ssh" / "id_ed25519",
                    Path.home() / ".ssh" / "id_rsa",
                ]:
                    if candidate.is_file():
                        body["sshPrivateKey"] = candidate.read_text(encoding="utf-8")
                        break
        code, data = self._request("POST", "/servers", body)
        if code not in (200, 201):
            raise RuntimeError(f"Create server failed ({code}): {data}")
        return str(data["id"])

    def ensure_secrets(self, app_id: str, environment: str, specs: list[dict]) -> None:
        self.ensure_token()
        code, data = self._request(
            "GET", f"/secrets?applicationId={app_id}&environment={environment}"
        )
        if code != 200:
            raise RuntimeError(f"List secrets failed ({code}): {data}")
        existing = {v["key"] for v in data.get("variables", [])}
        for spec in specs:
            key = spec["key"]
            if key in existing:
                continue
            code, data = self._request(
                "POST",
                "/secrets",
                {
                    "applicationId": app_id,
                    "environment": environment,
                    "key": key,
                    "value": spec.get("value", ""),
                    "type": spec.get("type", "Normal"),
                },
            )
            if code not in (200, 201):
                raise RuntimeError(f"Create secret {environment}/{key} failed ({code}): {data}")

    def trigger_deploy(
        self,
        *,
        application_id: str,
        server_id: str,
        environment: str,
        git_ref_type: str,
        git_ref_value: str,
    ) -> dict:
        self.ensure_token()
        code, data = self._request(
            "POST",
            "/deployments/trigger",
            {
                "applicationId": application_id,
                "serverId": server_id,
                "environment": environment,
                "gitRefType": git_ref_type,
                "gitRefValue": git_ref_value,
            },
        )
        if code not in (200, 201, 202):
            raise RuntimeError(f"Trigger deploy failed ({code}): {data}")
        return data

    def list_deployments(self, application_id: str | None = None) -> list[dict]:
        self.ensure_token()
        path = "/deployments"
        if application_id:
            path += f"?applicationId={application_id}"
        code, data = self._request("GET", path)
        if code != 200:
            raise RuntimeError(f"List deployments failed ({code}): {data}")
        return data.get("deployments", [])
