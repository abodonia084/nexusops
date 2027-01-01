#!/usr/bin/env python3
"""Fetch all buffered log lines for a deployment via WebSocket."""
from __future__ import annotations

import asyncio
import json
import os
import sys
import urllib.request

try:
    import websockets
except ImportError:
    sys.exit("pip install websockets")

API = os.getenv("NEXUSOPS_API_BASE", "http://127.0.0.1:8000/api/v1").rstrip("/")
WS = os.getenv("NEXUSOPS_WS_ORIGIN") or API.replace("http", "ws", 1)
USER = os.getenv("NEXUSOPS_USERNAME", "admin@nexusops.internal")
PASS = os.getenv("NEXUSOPS_PASSWORD")
if not PASS:
    sys.exit("Set NEXUSOPS_PASSWORD to the password of the NexusOps user.")
DEP = os.getenv("DEPLOYMENT_ID", "")


def login() -> str:
    req = urllib.request.Request(
        f"{API}/auth/login",
        data=json.dumps({"username": USER, "password": PASS}).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())["accessToken"]


async def stream(dep_id: str) -> None:
    token = login()
    url = f"{WS}/deployments/logs/ws/{dep_id}?token={token}"
    async with websockets.connect(url) as ws:
        while True:
            msg = await ws.recv()
            print(msg)
            if msg.startswith("[STATUS]"):
                break


if __name__ == "__main__":
    dep = DEP or sys.argv[1] if len(sys.argv) > 1 else ""
    if not dep:
        req = urllib.request.Request(f"{API}/deployments", headers={"Authorization": f"Bearer {login()}"})
        deps = json.loads(urllib.request.urlopen(req).read())["deployments"]
        dep = deps[0]["id"]
    asyncio.run(stream(dep))
