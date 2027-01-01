#!/usr/bin/env python3
"""End-to-end NexusOps project import from a local repository path.

Workflow (subcommands or `full`):
  setup          Register/update server, application, and secrets in NexusOps
  check          Readiness report (API + optional remote SSH)
  sync-deploy    Upload deploy/ bundle and compose file to remote staging path
  bootstrap-env  Copy selected keys from project .env to remote .env (first boot)
  backup         Optional pre-deploy backup on remote host
  cleanup-backup Remove a remote backup directory by name
  deploy         Trigger NexusOps deployment for configured environment
  full           setup → check → sync-deploy → bootstrap-env → deploy

Usage:
  python scripts/project_import/import_project.py --config project.yaml setup
  python scripts/project_import/import_project.py --config project.yaml full

Environment:
  NEXUSOPS_API_BASE, NEXUSOPS_USERNAME, NEXUSOPS_PASSWORD
  NEXUSOPS_SSH_KEY_PATH          PEM for NexusOps server registration
  PROJECT_SSH_PASSWORD           Password for remote host SSH (sync/backup)
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT / "scripts" / "project_import"))

from nexusops_client import NexusOpsClient  # noqa: E402
from ssh_remote import connect, remove_remote_path, run, upload_tree  # noqa: E402

try:
    import yaml
except ImportError:
    yaml = None


def _load_config(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    if yaml is not None:
        return yaml.safe_load(text) or {}
    return json.loads(text)


def _parse_dotenv(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    if not path.is_file():
        return out
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, val = line.partition("=")
        out[key.strip()] = val.strip().strip('"').strip("'")
    return out


def _resolve_project_root(cfg: dict) -> Path:
    raw = cfg.get("project", {}).get("root", ".")
    p = Path(raw)
    if not p.is_absolute():
        p = (Path.cwd() / p).resolve()
    if not p.is_dir():
        raise FileNotFoundError(f"Project root not found: {p}")
    return p


def _merge_manifest(cfg: dict, project_root: Path) -> dict:
    manifest_rel = cfg.get("project", {}).get("manifest", "deploy/nexusops/manifest.yaml")
    manifest_path = project_root / manifest_rel
    if not manifest_path.is_file():
        return cfg
    if yaml is None:
        print("Warning: PyYAML not installed — skipping manifest merge", file=sys.stderr)
        return cfg
    data = yaml.safe_load(manifest_path.read_text(encoding="utf-8")) or {}
    reg = data.get("nexusops_registration") or data.get("nexusopsRegistration") or {}
    if reg.get("application"):
        cfg.setdefault("application", {}).update(reg["application"])
    if reg.get("server"):
        cfg.setdefault("server", {}).update(reg["server"])
    if reg.get("secrets"):
        cfg.setdefault("secrets", {}).update(reg["secrets"])
    if reg.get("composeConfig"):
        cfg.setdefault("application", {})["composeConfig"] = reg["composeConfig"]
    elif reg.get("compose_config"):
        cfg.setdefault("application", {})["composeConfig"] = reg["compose_config"]
    if reg.get("artifactConfig"):
        cfg.setdefault("application", {})["artifactConfig"] = reg["artifactConfig"]
    elif reg.get("artifact_config"):
        cfg.setdefault("application", {})["artifactConfig"] = reg["artifact_config"]
    return cfg


def _client(cfg: dict) -> NexusOpsClient:
    nx = cfg.get("nexusops", {})
    return NexusOpsClient(
        api_base=nx.get("apiBase"),
        username=nx.get("username"),
        password=nx.get("password"),
    )


def _secret_values(cfg: dict, project_root: Path) -> dict[str, str]:
    env_rel = cfg.get("project", {}).get("envFile", ".env")
    return _parse_dotenv(project_root / env_rel)


def cmd_setup(cfg: dict, project_root: Path) -> None:
    client = _client(cfg)
    server = cfg["server"]
    app_cfg = cfg["application"]
    server_id = client.upsert_server(
        {
            "name": server["name"],
            "description": server.get("description", ""),
            "hostname": server["hostname"],
            "ipAddress": server["ipAddress"],
            "sshPort": server.get("sshPort", 22),
            "sshUsername": server["sshUsername"],
            "environment": server.get("environment", "PROD"),
            "tags": server.get("tags", []),
        },
        name=server["name"],
        ssh_key_path=server.get("sshKeyPath") or os.getenv("NEXUSOPS_SSH_KEY_PATH"),
    )
    print(f"Server id: {server_id}")

    payload = {
        "name": app_cfg["name"],
        "description": app_cfg.get("description", ""),
        "repositoryUrl": app_cfg["repositoryUrl"],
        "applicationType": app_cfg.get("applicationType", "NodeJS"),
        "defaultBranch": app_cfg.get("defaultBranch", "main"),
        "dockerfileLocation": app_cfg.get("dockerfileLocation", "./Dockerfile"),
        "healthCheckUrl": app_cfg.get("healthCheckUrl", "/health"),
        "publishedPort": app_cfg.get("publishedPort", 8080),
        "containerPort": app_cfg.get("containerPort", 3000),
        "deployStrategy": app_cfg.get("deployStrategy", "local_build_artifact"),
        "environments": app_cfg.get("environments", ["SIT"]),
        "tags": app_cfg.get("tags", []),
        "serverIds": [server_id],
        "composeConfig": app_cfg.get("composeConfig", {}),
        "artifactConfig": app_cfg.get("artifactConfig"),
    }
    app_id = client.upsert_application(payload, name=app_cfg["name"])
    print(f"Application id: {app_id}")

    dotenv = _secret_values(cfg, project_root)
    for env_name, specs in (cfg.get("secrets") or {}).items():
        resolved = []
        for spec in specs:
            val = spec.get("value")
            if val is None and spec.get("valueFrom"):
                val = dotenv.get(spec["valueFrom"], "")
            resolved.append(
                {"key": spec["key"], "type": spec.get("type", "Normal"), "value": val or ""}
            )
        client.ensure_secrets(app_id, env_name, resolved)
        print(f"Secrets ensured for {env_name}: {len(resolved)} keys")


def cmd_check(cfg: dict, project_root: Path) -> int:
    client = _client(cfg)
    app_name = cfg["application"]["name"]
    server_name = cfg["server"]["name"]
    app = client.find_application(app_name)
    srv = client.find_server(server_name)
    ok = True
    print("=== NexusOps project readiness ===")
    print(f"  Application registered: {'yes' if app else 'NO'} ({app_name})")
    print(f"  Server registered:      {'yes' if srv else 'NO'} ({server_name})")
    ok = ok and bool(app) and bool(srv)
    if app:
        cc = app.get("composeConfig") or {}
        for env in cfg["application"].get("environments", []):
            has = env in cc and cc[env].get("remotePath")
            print(f"  composeConfig.{env}:     {'ok' if has else 'MISSING'}")
            ok = ok and has
    deploy_dir = project_root / "deploy"
    print(f"  Local deploy/ dir:       {'ok' if deploy_dir.is_dir() else 'MISSING'}")
    ok = ok and deploy_dir.is_dir()
    remote = cfg.get("remote", {})
    if remote.get("host") and os.getenv("PROJECT_SSH_PASSWORD"):
        try:
            ssh = connect(
                host=remote["host"],
                username=remote.get("username", cfg["server"]["sshUsername"]),
                password=os.getenv("PROJECT_SSH_PASSWORD"),
            )
            staging = remote.get("stagingPath") or list(
                (cfg["application"].get("composeConfig") or {}).values()
            )[0]["remotePath"]
            code, out, _ = run(ssh, f"test -d {staging} && echo ok || echo missing", check=False)
            print(f"  Remote staging path:     {out.strip()}")
            ssh.close()
        except Exception as exc:
            print(f"  Remote SSH check:        FAILED ({exc})")
    else:
        print("  Remote SSH check:        skipped (set PROJECT_SSH_PASSWORD)")
    return 0 if ok else 1


def cmd_sync_deploy(cfg: dict, project_root: Path) -> None:
    remote = cfg.get("remote", {})
    host = remote.get("host") or cfg["server"]["ipAddress"]
    user = remote.get("username") or cfg["server"]["sshUsername"]
    password = os.getenv("PROJECT_SSH_PASSWORD")
    compose_cfg = cfg["application"]["composeConfig"]
    sit = compose_cfg.get("SIT") or next(iter(compose_cfg.values()))
    staging = remote.get("stagingPath") or sit["remotePath"]
    compose_file = sit.get("composeFile", "docker-compose.staging.yml")

    ssh = connect(host=host, username=user, password=password)
    print(f"Uploading deploy/ → {staging}/deploy")
    upload_tree(ssh, str(project_root / "deploy"), f"{staging}/deploy")
    local_compose = project_root / compose_file
    if local_compose.is_file():
        sftp = ssh.open_sftp()
        sftp.put(str(local_compose), f"{staging}/{compose_file}")
        sftp.close()
        print(f"Uploaded {compose_file}")
    run(ssh, f"find {staging}/deploy -name '*.sh' -exec sed -i 's/\\r$//' {{}} \\; -exec chmod +x {{}} \\;", check=False)
    ssh.close()
    print("Deploy bundle synced.")


def cmd_bootstrap_env(cfg: dict, project_root: Path) -> None:
    remote = cfg.get("remote", {})
    host = remote.get("host") or cfg["server"]["ipAddress"]
    user = remote.get("username") or cfg["server"]["sshUsername"]
    password = os.getenv("PROJECT_SSH_PASSWORD")
    compose_cfg = cfg["application"]["composeConfig"]
    sit = compose_cfg.get("SIT") or next(iter(compose_cfg.values()))
    staging = remote.get("stagingPath") or sit["remotePath"]
    dotenv = _secret_values(cfg, project_root)
    if not dotenv:
        print("No local .env — skip bootstrap")
        return
    lines = [f"{k}={v}" for k, v in dotenv.items()]
    content = "\n".join(lines) + "\n"
    ssh = connect(host=host, username=user, password=password)
    sftp = ssh.open_sftp()
    with sftp.file(f"{staging}/.env", "w") as f:
        f.write(content)
    sftp.close()
    ssh.close()
    print(f"Wrote {staging}/.env from project env file")


def cmd_backup(cfg: dict, project_root: Path) -> None:
    backup_cfg = cfg.get("backup") or {}
    if not backup_cfg.get("enabled"):
        print("Backup disabled in config — skip")
        return
    remote = cfg.get("remote", {})
    host = remote.get("host") or cfg["server"]["ipAddress"]
    user = remote.get("username") or cfg["server"]["sshUsername"]
    password = os.getenv("PROJECT_SSH_PASSWORD")
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    root = backup_cfg.get("remoteBackupRoot") or remote.get("stagingPath", "") + "/backups"
    label = backup_cfg.get("label", "pre-nexusops")
    backup_dir = f"{root}/{label}-{ts}"
    ssh = connect(host=host, username=user, password=password)
    run(ssh, f"mkdir -p {backup_dir}/images {backup_dir}/database")
    containers = backup_cfg.get("containers") or []
    for cname in containers:
        run(ssh, f"docker inspect {cname} >/dev/null 2>&1 && docker commit {cname} {cname}-backup && docker save -o {backup_dir}/images/{cname}.tar {cname}-backup || true", check=False)
    db = backup_cfg.get("dbContainer")
    if db:
        run(ssh, f"docker exec {db} pg_dumpall -U postgres 2>/dev/null | gzip > {backup_dir}/database/dump.sql.gz || true", check=False)
    run(ssh, f'echo \'{{"created":"{ts}","label":"{label}"}}\' > {backup_dir}/manifest.json')
    ssh.close()
    print(f"Backup created at {backup_dir}")


def cmd_cleanup_backup(cfg: dict, *, path: str | None = None) -> None:
    remote = cfg.get("remote", {})
    host = remote.get("host") or cfg["server"]["ipAddress"]
    user = remote.get("username") or cfg["server"]["sshUsername"]
    password = os.getenv("PROJECT_SSH_PASSWORD")
    if not password:
        raise RuntimeError("Set PROJECT_SSH_PASSWORD for remote cleanup")
    target = path or os.getenv("PROJECT_BACKUP_PATH")
    if not target:
        raise RuntimeError("Pass --path or set PROJECT_BACKUP_PATH")
    ssh = connect(host=host, username=user, password=password)
    remove_remote_path(ssh, target)
    ssh.close()
    print(f"Removed remote backup: {target}")


def cmd_deploy(cfg: dict, project_root: Path) -> None:
    dep = cfg.get("deploy") or {}
    if not dep.get("environment"):
        print("No deploy.environment in config — skip")
        return
    client = _client(cfg)
    app = client.find_application(cfg["application"]["name"])
    srv = client.find_server(cfg["server"]["name"])
    if not app or not srv:
        raise RuntimeError("Run setup first")
    result = client.trigger_deploy(
        application_id=str(app["id"]),
        server_id=str(srv["id"]),
        environment=dep["environment"],
        git_ref_type=dep.get("gitRefType", "branch"),
        git_ref_value=dep.get("gitRefValue", cfg["application"].get("defaultBranch", "main")),
    )
    print(json.dumps(result, indent=2))


def cmd_full(cfg: dict, project_root: Path) -> None:
    cmd_setup(cfg, project_root)
    code = cmd_check(cfg, project_root)
    if code != 0:
        print("Readiness check reported gaps — continuing optional steps")
    if os.getenv("PROJECT_SSH_PASSWORD"):
        cmd_sync_deploy(cfg, project_root)
        cmd_bootstrap_env(cfg, project_root)
        if (cfg.get("backup") or {}).get("enabled"):
            cmd_backup(cfg, project_root)
    else:
        print("PROJECT_SSH_PASSWORD not set — skipping remote sync/bootstrap")
    cmd_deploy(cfg, project_root)
    print("Full import workflow finished.")


def main() -> None:
    parser = argparse.ArgumentParser(description="NexusOps project import CLI")
    parser.add_argument("--config", "-c", required=True, help="Path to project YAML config")
    parser.add_argument("--path", help="Remote path for cleanup-backup")
    parser.add_argument(
        "command",
        choices=["setup", "check", "sync-deploy", "bootstrap-env", "backup", "cleanup-backup", "deploy", "full"],
    )
    args = parser.parse_args()
    config_path = Path(args.config).resolve()
    if not config_path.is_file():
        print(f"Config not found: {config_path}", file=sys.stderr)
        sys.exit(1)
    cfg = _load_config(config_path)
    cfg = _merge_manifest(cfg, _resolve_project_root(cfg))
    project_root = _resolve_project_root(cfg)
    handlers = {
        "setup": lambda: cmd_setup(cfg, project_root),
        "check": lambda: sys.exit(cmd_check(cfg, project_root)),
        "sync-deploy": lambda: cmd_sync_deploy(cfg, project_root),
        "bootstrap-env": lambda: cmd_bootstrap_env(cfg, project_root),
        "backup": lambda: cmd_backup(cfg, project_root),
        "cleanup-backup": lambda: cmd_cleanup_backup(cfg, path=args.path),
        "deploy": lambda: cmd_deploy(cfg, project_root),
        "full": lambda: cmd_full(cfg, project_root),
    }
    handlers[args.command]()


if __name__ == "__main__":
    main()
