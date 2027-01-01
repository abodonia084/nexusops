# Document 10 - Security Architecture Document

This document defines the security architecture, encryption standards, secrets management, and Role-Based Access Control (RBAC) permission mappings.

---

## 10.1 Data Encryption Standards

### 1. In-Transit Encryption
* **HTTPS/TLS**: Every external communication channel between client web browsers and the FastAPI backend must enforce **TLS 1.3** (with TLS 1.2 as fallback). Insecure HTTP requests are blocked or redirected.
* **WSS (Secure WebSockets)**: Telemetry logs stdout tail logs and continuous deployment logs must run over **WSS** connections.
* **SSH Tunnels (Paramiko)**: Tunnel requests to target docker host socket directories are authenticated using key pairs. Host signatures are verified against a local `known_hosts` directory to prevent MitM.

### 2. At-Rest Encryption
* **Enforced Encryption**: Database attributes labeled as sensitive (e.g. `ssh_encrypted_key` in `servers` table and secret `env_value` in `env_variables` table) are encrypted using **AES-256-GCM** (Galois/Counter Mode).
* **Key Management System (KMS)**: The backend decrypts secrets at runtime using a Master Key stored in an external environment (e.g. HashiCorp Vault or AWS KMS). Decryption keys are never stored inside the database.

---

## 10.2 Role-Based Access Control (RBAC)
The platform defines four engineering clearances:

1. **Admin (Root Admin)**: Global config mapping. Authorized to manage user directories, decommission servers, delete containers, and configure secrets.
2. **DevOps (Systems DevOps)**: Operations focus. Authorized to run pipeline triggers, perform version rollbacks, check SSH tunnels, start/stop/restart containers, and trigger database backups. Bypasses normal security prompts but cannot delete physical servers or change user roles.
3. **Developer (Software Dev)**: Service build focus. Authorized to register code repositories, deploy branches, toggle CI/CD check scopes, and tail container logs. Restricted from SSH diagnostic execution, direct secret decryptions, or host-level edits.
4. **Viewer (Guest Auditor)**: Read-only access. Restricted from triggering pipelines, managing secrets, or executing container operations.

---

## 10.3 Permission Matrix

| Operation Category | Specific Feature Action | Admin | DevOps | Developer | Viewer |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **User Directory** | View active user roles | Yes | Yes | Yes | Yes |
| | Edit/Modify user roles | **Yes** | No | No | No |
| **Server Registry** | View server nodes and metrics | Yes | Yes | Yes | Yes |
| | Register server host details | **Yes** | **Yes** | No | No |
| | Test server SSH tunnel key | **Yes** | **Yes** | No | No |
| | Decommission server node | **Yes** | No | No | No |
| **Application Register**| View application metadata | Yes | Yes | Yes | Yes |
| | Create application profiles | **Yes** | **Yes** | **Yes** | No |
| | Remove application mappings | **Yes** | **Yes** | **Yes** | No |
| **Deploy & Rollbacks** | Trigger deployment build | **Yes** | **Yes** | **Yes** | No |
| | Trigger version rollback fallback | **Yes** | **Yes** | No | No |
| **Container Control** | Start / Stop / Restart container | **Yes** | **Yes** | No | No |
| | Purge / Delete container | **Yes** | No | No | No |
| | Tail stdout logs / Export logs | Yes | Yes | Yes | Yes |
| **Secrets Management** | View variable constants (masked) | Yes | Yes | Yes | Yes |
| | Create normal/secret constants | **Yes** | **Yes** | **Yes** | No |
| | Decrypt / Reveal secret constants| **Yes** | **Yes** | No | No |
| | Remove variable constants | **Yes** | **Yes** | **Yes** | No |
| **Backup Snapshots** | View backup catalog histories | Yes | Yes | Yes | Yes |
| | Trigger backup snapshot tasks | **Yes** | **Yes** | **Yes** | No |
| **Compliance Logs** | Search & View compliance audits | Yes | Yes | Yes | Yes |
