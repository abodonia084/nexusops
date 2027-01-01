"""AES-256-GCM symmetric encryption for sensitive fields (SSH keys, secret env vars).

The master key is sourced from AES_MASTER_KEY in the environment.  The raw
string is padded or truncated to exactly 32 bytes so that the module is
robust to keys of any length while keeping the key material in config.
"""
import base64
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.config import settings


def _key() -> bytes:
    raw = settings.AES_MASTER_KEY.encode("utf-8")
    # Pad with null bytes or truncate to 32 bytes (AES-256 key length)
    return raw[:32].ljust(32, b"\x00")


def encrypt(plaintext: str) -> str:
    """Encrypt plaintext and return a base64-encoded nonce‖ciphertext+tag string."""
    nonce = os.urandom(12)          # 96-bit nonce; unique per encryption
    aesgcm = AESGCM(_key())
    ciphertext = aesgcm.encrypt(nonce, plaintext.encode("utf-8"), None)
    return base64.b64encode(nonce + ciphertext).decode("utf-8")


def decrypt(token: str) -> str:
    """Decrypt a token produced by :func:`encrypt` and return the plaintext."""
    data = base64.b64decode(token.encode("utf-8"))
    nonce, ciphertext = data[:12], data[12:]
    aesgcm = AESGCM(_key())
    return aesgcm.decrypt(nonce, ciphertext, None).decode("utf-8")
