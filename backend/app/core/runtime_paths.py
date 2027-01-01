from __future__ import annotations

import sys
from pathlib import Path


def app_runtime_root() -> Path:
    """Return the runtime root for dev, packaged, or frozen execution."""
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[3]


def bundled_asset_path(*parts: str) -> Path:
    """Resolve paths inside a PyInstaller bundle when present."""
    if hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS).joinpath(*parts)  # type: ignore[attr-defined]
    return app_runtime_root().joinpath(*parts)
