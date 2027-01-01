#!/usr/bin/env python3
"""Test deployment log WebSocket through nginx proxy (localhost:3000)."""
from __future__ import annotations

import asyncio
import json
import os
import sys
import urllib.request

try:
    import websockets
except ImportError:
    print("pip install websockets", file=sys.stderr)
    sys.exit(1)

API = os.getenv("NEXUSOPS_API_BASE", "http://127.0.0.1:3000/api/v1").rstrip("/")
WS_ORIGIN = os.getenv("NEXUSOPS_WS_ORIGIN") or API.replace("http", "ws", 1)
USER = os.getenv("NEXUSOPS_USERNAME", "admin@nexusops.internal")
PASS = os.getenv("NEXUSOPS_PASSWORD")
if not PASS:
    sys.exit("Set NEXUSOPS_PASSWORD to the password of the NexusOps user.")


def login() -> str:
    req = urllib.request.Request(
        f"{API}/auth/login",
        data=json.dumps({"username": USER, "password": PASS}).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read())
    return data["accessToken"]


async def main() -> int:
    token = login()
    # Use latest deployment id or a fake uuid — we only test WS handshake + auth
    req = urllib.request.Request(f"{API}/deployments", headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        deps = json.loads(resp.read()).get("deployments") or []
    dep_id = deps[0]["id"] if deps else "00000000-0000-0000-0000-000000000001"
    url = f"{WS_ORIGIN}/deployments/logs/ws/{dep_id}?token={token}"
    print(f"Connecting: {url[:80]}...")
    try:
        async with websockets.connect(url, open_timeout=10) as ws:
            print("WebSocket connected OK")
            try:
                msg = await asyncio.wait_for(ws.recv(), timeout=3)
                print(f"First frame: {msg[:120]}")
            except asyncio.TimeoutError:
                print("No frames yet (OK — deployment may be finished)")
        return 0
    except Exception as exc:
        print(f"WebSocket FAILED: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
