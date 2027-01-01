"""Real SSH diagnostics via Paramiko.

Used by the POST /servers/{id}/test-ssh endpoint to verify that a registered
server is reachable and that Docker is installed on it.
"""
from app.services.metrics_service import MetricsServiceError, collect_host_metrics
from app.services.ssh_client import HostKeyMismatchError, open_ssh_client

__all__ = ["HostKeyMismatchError", "open_ssh_client", "test_ssh_connection"]


def test_ssh_connection(
    *,
    hostname: str,
    ip_address: str,
    port: int,
    username: str,
    encrypted_key: str,
    expected_fingerprint: str | None = None,
    timeout: int = 15,
) -> dict:
    """Attempt a real SSH connection using the stored (AES-encrypted) private key.

    Returns a dict:
        ssh_connected   bool
        latency_ms      int   (0 when not connected)
        docker_installed bool
        message         str   (human-readable status or error)
        host_key_fingerprint str | None
        host_key_trusted bool
    """
    result = {
        "ssh_connected": False,
        "latency_ms": 0,
        "docker_installed": False,
        "message": "",
        "host_key_fingerprint": expected_fingerprint,
        "host_key_trusted": bool(expected_fingerprint),
    }

    try:
        live = collect_host_metrics(
            ip_address=ip_address,
            port=port,
            username=username,
            encrypted_key=encrypted_key,
            expected_fingerprint=expected_fingerprint,
            timeout=timeout,
        )
    except HostKeyMismatchError as exc:
        result["message"] = str(exc)
        return result
    except MetricsServiceError as exc:
        result["message"] = str(exc)
        return result
    except ValueError as exc:
        result["message"] = str(exc)
        return result

    result["ssh_connected"] = True
    result["latency_ms"] = live.latency_ms
    result["docker_installed"] = live.docker_installed
    result["cpu"] = live.cpu
    result["ram"] = live.ram
    result["disk"] = live.disk
    result["uptime"] = live.uptime
    result["host_key_fingerprint"] = live.host_key_fingerprint
    result["host_key_trusted"] = bool(live.host_key_fingerprint)

    docker_label = "installed" if live.docker_installed else "not found"
    result["message"] = (
        f"Connected in {live.latency_ms}ms as '{username}'. "
        f"CPU: {live.cpu}%  RAM: {live.ram}%  Disk: {live.disk}%  Uptime: {live.uptime}. "
        f"Docker: {docker_label}."
    )
    return result
