"""Direct Docker control over SSH (Phase 6).

Drives the **target host's own Docker daemon** over a Paramiko SSH session,
reusing ``server_service.open_ssh_client`` (the same AES-decrypted key path used
by the Phase 5 deploy engine). Unlike the deploy engine these are synchronous
request/response calls — list resources, control a container, prune, tail logs —
not streamed pipelines.

Containers/images/volumes/networks are **runtime-only**: every call hits the live
daemon, nothing is persisted (CLAUDE.md: "Container is runtime-only — no DB
table").

Parsing strategy: each ``docker ... --format`` template emits fields joined by a
``|||`` delimiter (three pipes — vanishingly unlikely to appear inside an id,
name, image tag, status, or subnet) with one row per line. Container/volume/
network identifiers are validated + ``shlex``-quoted before interpolation so a
hostile name can never break out of the remote command.
"""
import shlex
import socket
import time

import paramiko

from app.models.server import Server
from app.services import server_service
from app.services.ssh_client import HostKeyMismatchError

SEP = "|||"
DEFAULT_EXEC_TIMEOUT = 30
LOG_TAIL_DEFAULT = 200
LOG_TAIL_MAX = 2000

# docker ps / images / volume / network format templates
_PS_FMT = SEP.join(
    ["{{.ID}}", "{{.Names}}", "{{.Image}}", "{{.State}}", "{{.Status}}", "{{.Ports}}"]
)
_STATS_FMT = SEP.join(["{{.ID}}", "{{.CPUPerc}}", "{{.MemUsage}}"])
_IMAGES_FMT = SEP.join(
    ["{{.ID}}", "{{.Repository}}", "{{.Tag}}", "{{.Size}}", "{{.CreatedSince}}"]
)
_VOL_FMT = SEP.join(["{{.Name}}", "{{.Driver}}", "{{.Scope}}"])
# Network subnet needs inspect; ls -q | xargs inspect gets everything in one call.
_NET_INSPECT_FMT = SEP.join(
    ["{{.Name}}", "{{.Driver}}", "{{.Scope}}", "{{range .IPAM.Config}}{{.Subnet}} {{end}}"]
)

_PRUNE_COMMANDS = {
    "images": "docker image prune -af",
    "volumes": "docker volume prune -f",
    "networks": "docker network prune -f",
    "containers": "docker container prune -f",
    "system": "docker system prune -af",
}


class DockerServiceError(Exception):
    """Raised when a Docker operation cannot complete.

    ``timeout`` distinguishes an unreachable/slow host (→ 504 at the API layer)
    from a daemon-level failure (→ 502).
    """

    def __init__(self, message: str, *, timeout: bool = False):
        super().__init__(message)
        self.message = message
        self.timeout = timeout


# --------------------------------------------------------------------------- #
# Low-level helpers
# --------------------------------------------------------------------------- #


def _connect(server: Server) -> paramiko.SSHClient:
    try:
        client, _ = server_service.open_ssh_client(
            ip_address=server.ip_address,
            port=server.ssh_port,
            username=server.ssh_username,
            encrypted_key=server.ssh_encrypted_key,
            expected_fingerprint=server.ssh_host_key_fingerprint,
        )
        return client
    except (socket.timeout, TimeoutError) as exc:
        raise DockerServiceError(f"SSH connection timed out: {exc}", timeout=True)
    except (paramiko.SSHException, OSError, ValueError, HostKeyMismatchError) as exc:
        raise DockerServiceError(f"SSH connection failed: {exc}")


def _exec(client: paramiko.SSHClient, command: str, *, timeout: int = DEFAULT_EXEC_TIMEOUT):
    """Run a remote command, returning ``(exit_status, stdout, stderr)``.

    No PTY — stdout/stderr are kept separate so machine-readable ``--format``
    output parses cleanly.
    """
    try:
        _, stdout, stderr = client.exec_command(command, timeout=timeout)
        out = stdout.read().decode("utf-8", errors="replace")
        err = stderr.read().decode("utf-8", errors="replace")
        code = stdout.channel.recv_exit_status()
        return code, out, err
    except (socket.timeout, TimeoutError) as exc:
        raise DockerServiceError(f"Command timed out: {exc}", timeout=True)
    except paramiko.SSHException as exc:
        raise DockerServiceError(f"Remote command failed: {exc}")


def _rows(out: str) -> list[list[str]]:
    rows = []
    for line in out.splitlines():
        line = line.strip()
        if line:
            rows.append(line.split(SEP))
    return rows


def _map_state(state: str) -> str:
    s = (state or "").strip().lower()
    if s == "running":
        return "running"
    if s == "restarting":
        return "restarting"
    return "stopped"


def _parse_cpu(value: str) -> float:
    try:
        return round(float(value.replace("%", "").strip()), 2)
    except (ValueError, AttributeError):
        return 0.0


def quote_name(name: str) -> str:
    """Shell-quote a Docker resource identifier for safe interpolation."""
    return shlex.quote(name)


# --------------------------------------------------------------------------- #
# Containers
# --------------------------------------------------------------------------- #


def list_containers(server: Server) -> list[dict]:
    client = _connect(server)
    try:
        code, out, err = _exec(client, f"docker ps -a --format '{_PS_FMT}'")
        if code != 0:
            raise DockerServiceError(
                err.strip() or "Unable to list containers (is Docker installed and running?)."
            )

        containers: list[dict] = []
        by_id: dict[str, dict] = {}
        for cols in _rows(out):
            cols = (cols + [""] * 6)[:6]
            cid, name, image, state, status_str, ports = cols
            entry = {
                "id": cid,
                "server_id": str(server.id),
                "server_name": server.name,
                "name": name,
                "image": image,
                "status": _map_state(state),
                "uptime": status_str or "—",
                "ports": ports or "—",
                "cpu_percent": 0.0,
                "memory_usage": "—",
            }
            containers.append(entry)
            by_id[cid] = entry

        # Best-effort live stats merge (only running containers report here).
        try:
            scode, sout, _ = _exec(client, f"docker stats --no-stream --format '{_STATS_FMT}'")
            if scode == 0:
                for cols in _rows(sout):
                    cols = (cols + [""] * 3)[:3]
                    sid, cpu, mem = cols
                    target = by_id.get(sid)
                    if target:
                        target["cpu_percent"] = _parse_cpu(cpu)
                        target["memory_usage"] = mem.strip() or "—"
        except DockerServiceError:
            pass  # stats are non-essential; the list still returns

        return containers
    finally:
        client.close()


def container_action(server: Server, name: str, action: str) -> dict:
    if action not in ("start", "stop", "restart"):
        raise DockerServiceError(f"Unsupported container action '{action}'.")
    client = _connect(server)
    try:
        code, out, err = _exec(client, f"docker {action} {quote_name(name)}")
        success = code == 0
        message = (out.strip() or err.strip() or
                   (f"Container '{name}' {action} dispatched." if success else "Action failed."))
        if not success:
            raise DockerServiceError(message)
        return {"container_name": name, "action": action, "success": True, "message": message}
    finally:
        client.close()


def remove_container(server: Server, name: str) -> dict:
    client = _connect(server)
    try:
        code, out, err = _exec(client, f"docker rm -f {quote_name(name)}")
        if code != 0:
            raise DockerServiceError(err.strip() or f"Failed to remove container '{name}'.")
        return {
            "container_name": name,
            "action": "remove",
            "success": True,
            "message": out.strip() or f"Container '{name}' purged.",
        }
    finally:
        client.close()


def container_logs(server: Server, name: str, tail: int = LOG_TAIL_DEFAULT) -> list[str]:
    tail = max(1, min(int(tail), LOG_TAIL_MAX))
    client = _connect(server)
    try:
        # 2>&1 merges stderr (apps commonly log there) into ordered stdout.
        code, out, err = _exec(
            client,
            f"docker logs --timestamps --tail {tail} {quote_name(name)} 2>&1",
            timeout=45,
        )
        if code != 0 and not out.strip():
            raise DockerServiceError(err.strip() or f"Failed to read logs for '{name}'.")
        return [line for line in out.splitlines()]
    finally:
        client.close()


def iter_container_log_lines(server: Server, name: str, *, tail: int = 50):
    """Yield live log lines from ``docker logs -f`` over SSH (Remediation Phase 6)."""
    tail = max(1, min(int(tail), LOG_TAIL_MAX))
    client = _connect(server)
    channel = None
    try:
        transport = client.get_transport()
        if transport is None:
            raise DockerServiceError("SSH transport unavailable.")
        channel = transport.open_session()
        channel.settimeout(300)
        channel.exec_command(f"docker logs -f --tail {tail} {quote_name(name)} 2>&1")
        while True:
            if channel.recv_ready():
                chunk = channel.recv(4096).decode("utf-8", errors="replace")
                if not chunk:
                    break
                for line in chunk.splitlines():
                    if line:
                        yield line
            elif channel.exit_status_ready():
                break
            else:
                time.sleep(0.1)
    except (socket.timeout, TimeoutError) as exc:
        raise DockerServiceError(f"Log stream timed out: {exc}", timeout=True)
    except (paramiko.SSHException, OSError) as exc:
        raise DockerServiceError(f"Log stream failed: {exc}")
    finally:
        if channel is not None:
            try:
                channel.close()
            except OSError:
                pass
        client.close()


# --------------------------------------------------------------------------- #
# Images / Volumes / Networks
# --------------------------------------------------------------------------- #


def list_images(server: Server) -> list[dict]:
    client = _connect(server)
    try:
        code, out, err = _exec(client, f"docker images --format '{_IMAGES_FMT}'")
        if code != 0:
            raise DockerServiceError(err.strip() or "Unable to list images.")
        images = []
        for cols in _rows(out):
            cols = (cols + [""] * 5)[:5]
            iid, repo, tag, size, created = cols
            images.append(
                {
                    "id": iid,
                    "repository": repo or "<none>",
                    "tag": tag or "<none>",
                    "size": size or "—",
                    "created": created or "—",
                }
            )
        return images
    finally:
        client.close()


def list_volumes(server: Server) -> list[dict]:
    client = _connect(server)
    try:
        code, out, err = _exec(client, f"docker volume ls --format '{_VOL_FMT}'")
        if code != 0:
            raise DockerServiceError(err.strip() or "Unable to list volumes.")
        volumes = []
        for cols in _rows(out):
            cols = (cols + [""] * 3)[:3]
            name, driver, scope = cols
            volumes.append(
                {"name": name, "driver": driver or "—", "scope": scope or "—", "size": "—"}
            )
        size_map: dict[str, str] = {}
        df_code, df_out, _ = _exec(client, "docker system df -v", timeout=60)
        if df_code == 0:
            size_map = _parse_volume_sizes(df_out)
        for vol in volumes:
            vol["size"] = size_map.get(vol["name"], "—")
        return volumes
    finally:
        client.close()


def _parse_volume_sizes(df_output: str) -> dict[str, str]:
    """Parse ``docker system df -v`` local volume SIZE column."""
    sizes: dict[str, str] = {}
    in_section = False
    for line in df_output.splitlines():
        stripped = line.strip()
        if stripped.startswith("VOLUME NAME"):
            in_section = True
            continue
        if not in_section:
            continue
        if not stripped or stripped.startswith("Build cache"):
            if sizes:
                break
            continue
        parts = stripped.split()
        if len(parts) >= 3:
            sizes[parts[0]] = parts[2]
    return sizes


def list_networks(server: Server) -> list[dict]:
    client = _connect(server)
    try:
        code, out, err = _exec(client, "docker network ls -q")
        if code != 0:
            raise DockerServiceError(err.strip() or "Unable to list networks.")
        networks = []
        for network_id in out.splitlines():
            network_id = network_id.strip()
            if not network_id:
                continue
            qid = shlex.quote(network_id)
            icode, iout, _ = _exec(
                client,
                f"docker network inspect {qid} -f '{_NET_INSPECT_FMT}'",
            )
            if icode != 0:
                continue
            for cols in _rows(iout):
                cols = (cols + [""] * 4)[:4]
                name, driver, scope, subnet = cols
                networks.append(
                    {
                        "name": name,
                        "driver": driver or "—",
                        "scope": scope or "—",
                        "subnet": subnet.strip() or "—",
                    }
                )
        return networks
    finally:
        client.close()


def remove_image(server: Server, image_ref: str) -> dict:
    client = _connect(server)
    try:
        quoted = shlex.quote(image_ref)
        code, out, err = _exec(client, f"docker rmi -f {quoted}", timeout=60)
        if code != 0:
            raise DockerServiceError(err.strip() or f"Unable to remove image '{image_ref}'.")
        return {
            "image_ref": image_ref,
            "message": out.strip() or f"Image '{image_ref}' removed.",
        }
    finally:
        client.close()


def prune(server: Server, resource: str) -> dict:
    command = _PRUNE_COMMANDS.get(resource)
    if command is None:
        raise DockerServiceError(f"Unsupported prune resource '{resource}'.")
    client = _connect(server)
    try:
        code, out, err = _exec(client, command, timeout=120)
        if code != 0:
            raise DockerServiceError(err.strip() or f"Prune of {resource} failed.")
        return {"resource": resource, "message": out.strip() or f"{resource} pruned. Nothing reclaimable."}
    finally:
        client.close()
