#!/usr/bin/env python3
"""Poll a NexusOps deployment until Success or Failed."""
from __future__ import annotations

import json
import os
import sys
import time
import urllib.request

API = "http://127.0.0.1:8000/api/v1"
APP_ID = "7faf64aa-40c5-4655-8a14-59f65f9adaa2"

USER = os.getenv("NEXUSOPS_USERNAME", "admin@nexusops.internal")
PASS = os.getenv("NEXUSOPS_PASSWORD")
if not PASS:
    sys.exit("Set NEXUSOPS_PASSWORD to the password of the NexusOps user.")


def login() -> str:
    req = urllib.request.Request(
        f"{API}/auth/login",
        data=json.dumps(
            {"username": USER, "password": PASS}
        ).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    return json.load(urllib.request.urlopen(req, timeout=30))["accessToken"]


def trigger(token: str) -> str:
    body = json.dumps(
        {
            "applicationId": APP_ID,
            "serverId": "828782fa-ee79-496d-96ad-32be70f7c79c",
            "environment": "PROD",
            "gitRefType": "branch",
            "gitRefValue": "main",
        }
    ).encode()
    req = urllib.request.Request(
        f"{API}/deployments/trigger",
        data=body,
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
        method="POST",
    )
    return json.load(urllib.request.urlopen(req, timeout=30))["deploymentId"]


def status(token: str, dep_id: str) -> str:
    req = urllib.request.Request(
        f"{API}/deployments?applicationId={APP_ID}",
        headers={"Authorization": f"Bearer {token}"},
    )
    for dep in json.load(urllib.request.urlopen(req, timeout=30))["deployments"]:
        if dep["id"] == dep_id:
            return dep["status"]
    raise RuntimeError("deployment not found")


def tail_logs(token: str, dep_id: str, n: int = 30) -> None:
    req = urllib.request.Request(
        f"{API}/deployments/{dep_id}/logs",
        headers={"Authorization": f"Bearer {token}"},
    )
    lines = json.load(urllib.request.urlopen(req, timeout=60)).get("lines", [])
    for line in lines[-n:]:
        sys.stdout.buffer.write((line + "\n").encode("utf-8", errors="replace"))


def main() -> int:
    for _ in range(60):
        try:
            urllib.request.urlopen(f"{API}/ready", timeout=5)
            break
        except OSError:
            time.sleep(5)
    else:
        print("NexusOps not ready", file=sys.stderr)
        return 1

    token = login()
    dep_id = trigger(token)
    print(f"deployment={dep_id}")

    for i in range(360):
        st = status(token, dep_id)
        if i % 6 == 0:
            print(f"status={st} ({i * 10}s)")
        if st in ("Success", "Failed"):
            print(f"FINAL={st}")
            if st == "Failed":
                tail_logs(token, dep_id)
            return 0 if st == "Success" else 2
        time.sleep(10)
    print("TIMEOUT")
    return 3


if __name__ == "__main__":
    raise SystemExit(main())
