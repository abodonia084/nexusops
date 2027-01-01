# Document 2 - Product Requirements Document (PRD)

## 2.1 Scope & Purpose
The PRD details the functional specifications for the 11 core modules of the NexusOps platform. Each module is reverse engineered from the prototype implementation to capture its exact business value, user actions, validations, and dependencies.

---

## 2.2 Dashboard Module
* **Business Purpose**: Provides real-time operational visibility into infrastructure health, active alarm incidents, and application status.
* **User Goals**: Rapidly check for system failures, inspect CPU/RAM spikes, review the last 5 deployments, and assess active alerts.
* **User Actions**:
  * View summary cards (Active Servers, Active Applications, Running Containers, Active Alarms).
  * Click navigation shortcuts to jump directly to target modules (e.g., click alarms to jump to Alerts tab).
  * View Recent Deployments table, Active Incidents list, and recent Audit Logs table.
* **Business Rules**:
  * Active alarms count must reflect only unresolved incident records.
  * Recent activity lists must show the latest 5 records sorted in descending chronological order.
* **Required Validations**: None (Read-only data aggregation).
* **Dependencies**: Mapped dynamically from Server, Application, Deployment, AlertIncident, and AuditLog tables.

---

## 2.3 Servers Module
* **Business Purpose**: Manages the physical host servers (compute nodes) that run containerized workloads.
* **User Goals**: Register new hosts, view real-time metrics (CPU, RAM, Disk load), check SSH network connectivity, and decommission servers.
* **User Actions**:
  * Add Server Form: Provide Name, Description, Hostname/FQDN, IP Address, SSH Port, SSH Username, SSH Key, Environment mapping, and Tags.
  * Delete/Decommission Server: Purge a server from the system (requires confirmation overlay).
  * SSH Diagnostics: Execute an SSH socket test to diagnostic stdout logs.
* **Business Rules**:
  * Server hostnames and IP addresses must be unique.
  * SSH port must be a valid integer between 1 and 65535 (default 22).
  * SSH keys must be stored in encrypted-at-rest formats (using AES-256).
  * Decommissioning a server fails if there are active applications deployed exclusively on it.
* **Required Validations**:
  * IP Address must conform to IPv4 or IPv6 format.
  * Hostname must be a valid FQDN or IP.
  * SSH username cannot be blank.
* **Dependencies**: Associated with applications via the Application-Server mapping table, and deployments.

---

## 2.4 Applications Module
* **Business Purpose**: Maps version-controlled code repositories to deployment metadata and Docker resources.
* **User Goals**: Register applications, manage registry commands (build, start), bind applications to host nodes, configure CI/CD triggers, and check local Docker subnets.
* **User Actions**:
  * Register Application Form: Name, Application Type (React, FastAPI, Flask, NodeJS, Spring Boot, Generic Docker), Description, Repo URL, Default branch, Dockerfile location, Build command, Health check route, Permitted Environments, Linked servers, and Tags.
  * Decommission Application: Remove an application (requires confirmation modal).
  * Launch DevOps Console Modal:
    * Docker Orchestration tab: View active container names, images, volumes, subnets.
    * CI/CD Setup Builder tab: Configure CI/CD automated push triggers (Linter, Vitest, CVE Scanner, Docker Image compilation, Auto-deploy toggle), view Github Actions YAML generator, and execute "Run Pipeline Test" simulation logs.
* **Business Rules**:
  * Application name must be unique.
  * Git repo URL must be valid.
  * Every application must be mapped to at least one permitted environment and one compute server.
* **Required Validations**:
  * Build command and Start command cannot be empty.
  * Health check route must start with a forward slash (`/`).
* **Dependencies**: Linked with servers and environment variables.

---

## 2.5 Deployments Module
* **Business Purpose**: Controls manual deployment executions, building code, packaging images, and updating containers.
* **User Goals**: Trigger manual builds, specify Git references (branch, tag, or commit hash), track build terminal outputs, and review deployment logs.
* **User Actions**:
  * Trigger deployment form: Select Application, Select Target Server Node, Select Git Ref Type (Branch, Tag, Commit), enter Git Ref value, click "Ship App".
  * View stdout live terminal simulator during deployment.
  * View historical table of all deployments (ID, Application, Target Server, Git ref, Commit detail, Time, Status, Duration).
* **Business Rules**:
  * Only DevOps and Admin roles can trigger deployments.
  * Deployment status moves from `Pending` -> `Running` -> `Success` or `Failed`.
  * If the health check route fails after three retries, the deployment status is marked as `Failed`.
* **Required Validations**:
  * Git ref value must be provided and cannot contain shell-escape characters.
* **Dependencies**: Directly references Applications and Servers tables.

---

## 2.6 Docker Resource Module
* **Business Purpose**: Direct container and image dashboard, querying target hosts' docker daemons.
* **User Goals**: Inspect active containers on any host, start/stop/restart containers, delete containers, view image catalogs, volumes, networks, and tail stdout/stderr streams.
* **User Actions**:
  * Subtabs: Containers, Images, Volumes, Networks.
  * Stop, Start, Restart container actions.
  * Purge Container (requires Admin role and confirmation).
  * Filter live container logs by search query.
  * Export/Download container stdout file dumps.
* **Business Rules**:
  * Containers status can be `running`, `stopped`, or `restarting`.
  * Stopping a container sets its CPU usage to 0%.
  * Deleting a container requires Root Admin approval.
* **Required Validations**: Log search filter operates on client-side search strings.
* **Dependencies**: Requires active Paramiko SSH socket connections to query host Docker daemon sockets (`/var/run/docker.sock`).

---

## 2.7 Secrets & Variables Module
* **Business Purpose**: Secure environment variables repository injected into containers during runtime.
* **User Goals**: Create parameters, toggle encryption rules, reveal/obscure secret values (gated by permissions), and delete variables.
* **User Actions**:
  * Choose Application and Environment (DEV, SIT, UAT, PROD) to inspect variables.
  * Declare Key Form: Key name, value, and type (Normal or Secret).
  * Reveal Secret: Unmask encrypted key (gated by DevOps/Admin permission).
  * Delete Variable.
* **Business Rules**:
  * Keys are automatically converted to uppercase snake-case (e.g., `AWS_ACCESS_KEY_ID`).
  * Mapped keys must be unique per Application + Environment context.
  * "Secret" types are encrypted using AES-256 and masked in the UI with bullet indicators.
* **Required Validations**:
  * Key name cannot contain whitespace or special symbols besides underscore (`_`).
* **Dependencies**: Bound to Applications table.

---

## 2.8 Version Rollbacks Module
* **Business Purpose**: Rapid restoration of stable application builds.
* **User Goals**: Compare active version with past releases and trigger immediate fallback to previous Git commit SHA.
* **User Actions**:
  * Pick Application to view releases.
  * Inspect Active Production Release parameters.
  * View target list of Historical Releases.
  * Click "Revert to this SHA" (triggers a rollback pipeline logs overlay).
* **Business Rules**:
  * Only deployments with status `Success` can serve as rollback targets.
  * Executing a rollback spawns a new deployment record labeled `ROLLBACK fallback reversion to stable version...` with status `Running` -> `Success`.
* **Required Validations**: None.
* **Dependencies**: Associated with Deployments and Applications tables.

---

## 2.9 Alerting & Incidents Module
* **Business Purpose**: Monitors infrastructure thresholds and fires alerts to designated notifications channels.
* **User Goals**: Define alerting threshold rules, toggle monitoring states, and review incident timelines.
* **User Actions**:
  * View list of active rules (CPU, RAM, Disk, Latency, Failure Rate).
  * Toggle Rule enabled/disabled.
  * View active unresolved incidents (Warning/Critical) and historical resolved incidents.
* **Business Rules**:
  * Incidents show severity (`Warning` or `Critical`) and details.
  * Alert rules contain channels (`slack`, `teams`, `email`).
* **Required Validations**: None.
* **Dependencies**: Binds rules to hosts and application containers.

---

## 2.10 Database Backups Module
* **Business Purpose**: Backs up database configurations or persistent application storage volumes.
* **User Goals**: Trigger manual backups, view historical logs of backups (success/failed), and download snapshots.
* **User Actions**:
  * Trigger Backup: Choose Application, Backup Type (Application or Database), and database name.
  * View historical backups table.
* **Business Rules**:
  * Backup runs in background. Creates a record with status `Success`, `Failed`, or `In Progress`.
* **Required Validations**: Database name required for "Database" type backup.
* **Dependencies**: Bound to Applications table.

---

## 2.11 Identity & Audits Module
* **Business Purpose**: Tracks user directories and records compliance audits.
* **User Goals**: View users list, view roles, search audit logs, and filter logs by action.
* **User Actions**:
  * View User Directory: Display Username, Email, Role (Admin, DevOps, Developer, Viewer), Status.
  * View Audit Logs table: Search text filter, filter by action types, inspect timestamps, IP addresses, and user roles.
* **Business Rules**:
  * Audit logs are immutable (no edits or deletions permitted).
  * Every server SSH diagnostic run, deployment trigger, rollback execution, and secret unmasking must write a sealed audit log.
* **Required Validations**: None.
* **Dependencies**: References Users and system action models.
