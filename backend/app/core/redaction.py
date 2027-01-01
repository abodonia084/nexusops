"""Remove credentials from text before it is logged, stored or streamed."""
from __future__ import annotations

import re

_URL_USERINFO = re.compile(r"(?P<scheme>[a-zA-Z][a-zA-Z0-9+.-]*://)[^\s/@]+@")
MASK = "***"


def redact(text: str) -> str:
    """Mask URL credentials and the configured Git token."""
    from app.config import settings

    safe = _URL_USERINFO.sub(rf"\g<scheme>{MASK}@", text)
    token = settings.GIT_CREDENTIALS_TOKEN
    return safe.replace(token, MASK) if token else safe
