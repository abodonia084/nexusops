"""Shared Paramiko SSH client helpers with strict host-key verification."""
from __future__ import annotations

import base64
import hashlib
import io

import paramiko

from app.config import settings
from app.services.secrets_service import decrypt


class HostKeyMismatchError(ValueError):
    """Raised when the remote host key does not match the stored fingerprint."""


def compute_host_key_fingerprint(key: paramiko.PKey) -> str:
    """Return a stable SHA256 fingerprint string for a host public key."""
    digest = hashlib.sha256(key.asbytes()).digest()
    return "SHA256:" + base64.b64encode(digest).decode("ascii").rstrip("=")


def _load_private_key(private_key_pem: str):
    """Parse a PEM private key, trying the common key types in turn."""
    for key_class in (paramiko.RSAKey, paramiko.Ed25519Key, paramiko.ECDSAKey):
        try:
            return key_class.from_private_key(io.StringIO(private_key_pem))
        except (paramiko.SSHException, ValueError):
            continue
    return None


class _HostKeyPolicy(paramiko.MissingHostKeyPolicy):
    def __init__(self, expected_fingerprint: str | None):
        self.expected_fingerprint = expected_fingerprint
        self.observed_fingerprint: str | None = None

    def missing_host_key(self, client, hostname, key):
        observed = compute_host_key_fingerprint(key)
        self.observed_fingerprint = observed

        if self.expected_fingerprint:
            if observed != self.expected_fingerprint:
                raise HostKeyMismatchError(
                    f"SSH host key mismatch for {hostname}: "
                    f"expected {self.expected_fingerprint}, got {observed}."
                )
            return

        if not settings.SSH_TRUST_ON_FIRST_USE:
            raise HostKeyMismatchError(
                f"No SSH host key fingerprint on record for {hostname}. "
                "Run POST /servers/{id}/test-ssh to register the host key."
            )


def open_ssh_client(
    *,
    ip_address: str,
    port: int,
    username: str,
    encrypted_key: str,
    timeout: int = 20,
    expected_fingerprint: str | None = None,
) -> tuple[paramiko.SSHClient, str | None]:
    """Open a connected Paramiko SSH client from a stored (AES-encrypted) key.

    Returns ``(client, observed_fingerprint)``. When trust-on-first-use applies,
    ``observed_fingerprint`` should be persisted on the server row.
    """
    private_key_pem = decrypt(encrypted_key)
    pkey = _load_private_key(private_key_pem)
    if pkey is None:
        raise ValueError(
            "Unsupported or invalid private key format (expected RSA, Ed25519, or ECDSA)."
        )

    policy = _HostKeyPolicy(expected_fingerprint)
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(policy)
    client.connect(
        hostname=ip_address,
        port=port,
        username=username,
        pkey=pkey,
        timeout=timeout,
        banner_timeout=timeout,
        auth_timeout=timeout,
        look_for_keys=False,
        allow_agent=False,
    )
    return client, policy.observed_fingerprint or expected_fingerprint
