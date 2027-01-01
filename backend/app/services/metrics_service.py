"""Live host metrics collection over SSH.

Extracted from ``server_service.test_ssh_connection`` so monitoring refresh
and SSH diagnostics share one implementation.
"""
from __future__ import annotations

import time
from dataclasses import dataclass

import paramiko

from app.services.ssh_client import HostKeyMismatchError, open_ssh_client


@dataclass
class HostMetrics:
    cpu: float = 0.0
    ram: float = 0.0
    disk: float = 0.0
    uptime: str = "Unknown"
    docker_installed: bool = False
    latency_ms: int = 0
    host_key_fingerprint: str | None = None


class MetricsServiceError(Exception):
    def __init__(self, message: str, *, timeout: bool = False):
        super().__init__(message)
        self.timeout = timeout


def derive_status(cpu: float, ram: float, disk: float) -> str:
    """Map live usage percentages to a server status."""
    if max(cpu, ram, disk) >= 90:
        return "Critical"
    if max(cpu, ram, disk) >= 75:
        return "Warning"
    return "Healthy"


def collect_host_metrics(
    *,
    ip_address: str,
    port: int,
    username: str,
    encrypted_key: str,
    expected_fingerprint: str | None = None,
    timeout: int = 20,
) -> HostMetrics:
    """SSH to a host and sample CPU, RAM, disk, uptime, and Docker presence."""
    metrics = HostMetrics()
    client: paramiko.SSHClient | None = None
    start = time.monotonic()

    try:
        client, observed_fingerprint = open_ssh_client(
            ip_address=ip_address,
            port=port,
            username=username,
            encrypted_key=encrypted_key,
            expected_fingerprint=expected_fingerprint,
            timeout=timeout,
        )
        metrics.host_key_fingerprint = observed_fingerprint
        metrics.latency_ms = int((time.monotonic() - start) * 1000)

        _, stdout, _ = client.exec_command(
            "docker --version 2>/dev/null && echo '__DOCKER_OK__'",
            timeout=10,
        )
        output = stdout.read().decode("utf-8", errors="replace")
        metrics.docker_installed = "__DOCKER_OK__" in output

        try:
            _, out, _ = client.exec_command("cat /proc/stat", timeout=5)
            raw1 = out.read().decode("utf-8", errors="replace")
            time.sleep(0.5)
            _, out, _ = client.exec_command("cat /proc/stat", timeout=5)
            raw2 = out.read().decode("utf-8", errors="replace")

            def _cpu_vals(text: str) -> list[int]:
                for line in text.splitlines():
                    if line.startswith("cpu "):
                        return [int(x) for x in line.split()[1:]]
                return []

            s1, s2 = _cpu_vals(raw1), _cpu_vals(raw2)
            if s1 and s2:
                idle_d = s2[3] - s1[3]
                total_d = sum(s2) - sum(s1)
                metrics.cpu = round(100 * (1 - idle_d / total_d), 1) if total_d else 0.0
        except Exception:
            pass

        try:
            _, out, _ = client.exec_command(
                "awk '/MemTotal/{t=$2}/MemAvailable/{a=$2}END{printf \"%.1f\",100*(t-a)/t}'"
                " /proc/meminfo",
                timeout=5,
            )
            metrics.ram = float(out.read().decode("utf-8", errors="replace").strip() or 0)
        except Exception:
            pass

        try:
            _, out, _ = client.exec_command(
                "df -P / | awk 'NR==2{gsub(/%/,\"\"); print $5}'",
                timeout=5,
            )
            metrics.disk = float(out.read().decode("utf-8", errors="replace").strip() or 0)
        except Exception:
            pass

        try:
            _, out, _ = client.exec_command(
                "awk '{s=int($1); printf \"%dd %dh %dm\",s/86400,(s%86400)/3600,(s%3600)/60}'"
                " /proc/uptime",
                timeout=5,
            )
            metrics.uptime = out.read().decode("utf-8", errors="replace").strip() or "Unknown"
        except Exception:
            pass

        return metrics

    except HostKeyMismatchError:
        raise
    except (paramiko.SSHException, OSError, TimeoutError, ValueError) as exc:
        raise MetricsServiceError(str(exc), timeout=True) from exc
    finally:
        if client is not None:
            client.close()
