"""Fire alert notifications to configured webhook channels.

Webhook URLs are read from environment/settings — never stored in the DB or repo.
Failures are logged and swallowed so metric/alert paths never 500.
"""
from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request

from app.config import settings

logger = logging.getLogger(__name__)

_CHANNEL_URL_ATTR = {
    "slack": "SLACK_WEBHOOK_URL",
    "teams": "TEAMS_WEBHOOK_URL",
    "email": "EMAIL_WEBHOOK_URL",
}


def channel_configured(channel: str) -> bool:
    attr = _CHANNEL_URL_ATTR.get(channel.lower())
    if not attr:
        return False
    url = getattr(settings, attr, None)
    return bool(url and str(url).strip())


def configured_channels() -> dict[str, bool]:
    return {ch: channel_configured(ch) for ch in _CHANNEL_URL_ATTR}


def _webhook_url(channel: str) -> str | None:
    attr = _CHANNEL_URL_ATTR.get(channel.lower())
    if not attr:
        return None
    url = getattr(settings, attr, None)
    return str(url).strip() if url else None


def _post_json(url: str, payload: dict) -> None:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        if resp.status >= 400:
            raise urllib.error.HTTPError(url, resp.status, resp.reason, resp.headers, None)


def send_alert(channel: str, *, title: str, message: str, severity: str) -> bool:
    """Post an alert to *channel*. Returns True on success, False otherwise."""
    url = _webhook_url(channel)
    if not url:
        logger.info("Notification channel '%s' is not configured — skipping.", channel)
        return False

    text = f"[{severity}] {title}\n{message}"

    if channel.lower() == "teams":
        payload = {"@type": "MessageCard", "text": text}
    else:
        # Slack incoming-webhook and generic email webhook both accept {text}
        payload = {"text": text}

    try:
        _post_json(url, payload)
        logger.info("Alert notification sent via %s.", channel)
        return True
    except Exception as exc:
        logger.warning("Failed to send %s notification: %s", channel, exc)
        return False


def notify_incident(channels: list[str], *, title: str, message: str, severity: str) -> None:
    for channel in channels:
        send_alert(channel, title=title, message=message, severity=severity)
