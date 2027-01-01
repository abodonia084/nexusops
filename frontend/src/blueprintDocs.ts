export const SYSTEM_METADATA_DOCS = {
  architecture: `
# Clean Architecture Blueprint

The portal implements Clean Architecture guidelines, strictly enforcing separation of concerns across physical and logical boundaries. This allows high scalability, testability, and technology flexibility.

\`\`\`
   +--------------------------------------------------------------+
   |                       PRESENTATION LAYER                     |
   |   (React Web Console / Admin Dashboard / Visual Analytics)   |
   +------------------------------+-------------------------------+
                                  | HTTP REST / WebSockets
                                  v
   +--------------------------------------------------------------+
   |                       APPLICATION LAYER                      |
   |              (FastAPI Services / Endpoint Controllers)        |
   +------------------------------+-------------------------------+
                                  | Core API Triggers
                                  v
   +--------------------------------------------------------------+
   |                         DOMAIN LAYER                         |
   |        (Business Rules / Validation Contracts / Entities)    |
   +------------------------------+-------------------------------+
                                  | Dependency Injection
                                  v
   +--------------------------------------------------------------+
   |                      INFRASTRUCTURE LAYER                    |
   |     (SSH Drivers / Docker client / SQLAlchemy REST / DB)     |
   +--------------------------------------------------------------+
\`\`\`

---

## Layer Responsibilities

### 1. Presentation Layer (V1 Frontend Console)
* **Technology**: React 19, TypeScript, Tailwind CSS, Lucide icons.
* **Responsibilities**: Orchestrates the UI rendering, state synchronization, client-side route guards based on JSON Web Tokens, and dynamic permission toggles depending on Role-Based Access Control (RBAC).

### 2. Application Layer
* **Technology**: Python FastAPI + Pydantic validators.
* **Responsibilities**: Contains application route handlers, middle-layer auth filters, background task queue triggers, and schema parsing (DTOs).

### 3. Domain Layer
* **Technology**: Pure Python.
* **Responsibilities**: Server connection validation logic, Git ref parsing constraints, deployment flow lifecycle states, encryption specifications at rest, and metric rule triggers.

### 4. Infrastructure Layer
* **Technology**: Docker API, SSH Socket Connection (Paramiko), PostgreSQL Storage (SQLAlchemy Engine), Loki & Prometheus adapters.
* **Responsibilities**: Executes actual host SSH queries, controls system processes, executes SQL DDL schemas, issues standard container actions, and tails Docker sockets.
`,

  databaseDesign: `
# Database Schema & Relational Model

The database state is normalized to **3rd Normal Form (3NF)** to avoid redundant states, while utilizing indexes specifically suited for operational queries (such as rapid log fetching and audit search).

## ER Diagram Schema Specs

\`\`\`
  +-------------------+        1         M        +--------------------+
  |      SERVERS      |<-------------------------|    DEPLOYMENTS     |
  +-------------------+                          +--------------------+
  | PK  id (UUID)     |                          | PK  id (UUID)      |
  |     name (varchar)|                          | FK  serverId (UUID)|
  |     ip_address    |                          | FK  appId (UUID)   |
  |     ssh_port      |                          |     status         |
  |     environment   |                          |     git_branch     |
  +-------------------+                          |     commit_hash    |
           1                                     |     deployed_at    |
           |                                     +--------------------+
           | 1                                             M
           v M                                             | 1
  +-------------------+        M                 |
  |  APP_SERVER_MAP   |----------------------------+
  +-------------------+
  | FK  app_id (UUID) |
  | FK  server_id     |
  +-------------------+
           ^ M
           | 1
  +-------------------+        1                 M        +--------------------+
  |   APPLICATIONS    |-------------------------->|   ENV_VARIABLES    |
  +-------------------+                           +--------------------+
  | PK  id (UUID)     |                           | PK  id (UUID)      |
  |     name (varchar)|                           | FK  appId (UUID)   |
  |     repo_url      |                           |     env_key        |
  |     app_type      |                           |     env_value      |
  +-------------------+                           |     is_secret      |
                                                  +--------------------+
\`\`\`

---

## Core SQL Tables Definitions (PostgreSQL Dialect)

### 1. Users Table (\`users\`)
\`\`\`sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(100) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    hashed_password VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL CHECK (role IN ('Admin', 'DevOps', 'Developer', 'Viewer')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_users_email ON users(email);
\`\`\`

### 2. Servers Table (\`servers\`)
\`\`\`sql
CREATE TABLE servers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    description TEXT,
    hostname VARCHAR(255) NOT NULL,
    ip_address VARCHAR(45) NOT NULL,
    ssh_port INTEGER NOT NULL DEFAULT 22,
    ssh_username VARCHAR(100) NOT NULL,
    ssh_encrypted_key TEXT NOT NULL,
    environment VARCHAR(20) NOT NULL CHECK (environment IN ('DEV', 'SIT', 'UAT', 'PROD')),
    tags VARCHAR(50)[],
    status VARCHAR(30) NOT NULL DEFAULT 'Healthy',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_servers_env ON servers(environment);
CREATE INDEX idx_servers_status ON servers(status);
\`\`\`

### 3. Applications Table (\`applications\`)
\`\`\`sql
CREATE TABLE applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) UNIQUE NOT NULL,
    description TEXT,
    repository_url VARCHAR(255) NOT NULL,
    application_type VARCHAR(50) NOT NULL,
    default_branch VARCHAR(100) DEFAULT 'main',
    dockerfile_location VARCHAR(255) DEFAULT './Dockerfile',
    build_command VARCHAR(255),
    start_command VARCHAR(255),
    health_check_url VARCHAR(255),
    tags VARCHAR(50)[],
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
\`\`\`

### 4. Deployments Table (\`deployments\`)
\`\`\`sql
CREATE TABLE deployments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    server_id UUID NOT NULL REFERENCES servers(id) ON DELETE RESTRICT,
    environment VARCHAR(20) NOT NULL,
    status VARCHAR(30) NOT NULL CHECK (status IN ('Pending', 'Running', 'Success', 'Failed', 'Rolled Back')),
    git_ref_type VARCHAR(20) NOT NULL,
    git_ref_value VARCHAR(100) NOT NULL,
    commit_hash VARCHAR(40) NOT NULL,
    commit_message TEXT,
    author VARCHAR(150),
    duration_ms INTEGER NOT NULL DEFAULT 0,
    deployed_by VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_deployments_app_id ON deployments(application_id);
CREATE INDEX idx_deployments_status ON deployments(status);
CREATE INDEX idx_deployments_created_at ON deployments(created_at DESC);
\`\`\`

### 5. Environment Variables Table (\`env_variables\`)
\`\`\`sql
CREATE TABLE env_variables (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    environment VARCHAR(20) NOT NULL,
    env_key VARCHAR(255) NOT NULL,
    env_value TEXT NOT NULL, -- Encrypted at rest using AES-256 for secrets
    type VARCHAR(30) NOT NULL CHECK (type IN ('Normal', 'Secret')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_app_env_key UNIQUE (application_id, environment, env_key)
);
CREATE INDEX idx_env_vars_app_env ON env_variables(application_id, environment);
\`\`\`

### 6. Audit Logs Table (\`audit_logs\`)
\`\`\`sql
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR(100) NOT NULL,
    username VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL,
    action VARCHAR(100) NOT NULL,
    resource VARCHAR(255) NOT NULL,
    details TEXT,
    ip_address VARCHAR(45) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_audit_created_at ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_action ON audit_logs(action);
\`\`\`
`,

  apiSpecifications: `
# Core REST API Specification

The API is structured following REST conventions, with JSON request/response bodies. Every endpoint except Auth is protected by bearer tokens with RBAC enforcement.

---

## 1. Authentication Endpoints

### \`POST /api/v1/auth/login\`
Authenticates user, issues JWT token and set cookies.
* **Request Header**: \`Content-Type: application/json\`
* **Request Body**:
  \`\`\`json
  {
    "username": "admin@nexusops.internal",
    "password": "SecretSecurePassword123"
  }
  \`\`\`
* **Success Response (200 OK)**:
  \`\`\`json
  {
    "access_token": "eyJhbGciOi...",
    "refresh_token": "eyJhbGciOi...",
    "token_type": "bearer",
    "user": {
      "id": "usr-01",
      "username": "admin@nexusops.internal",
      "role": "Admin"
    }
  }
  \`\`\`

---

## 2. Server Management Endpoints

### \`GET /api/v1/servers\`
Fetch lists of available servers with embedded metrics.
* **Authorization**: Bearer token (Viewer role minimum)
* **Response (200 OK)**:
  \`\`\`json
  [
    {
      "id": "srv-01",
      "name": "Production Edge Core",
      "hostname": "prod-edge-core.infra.company.internal",
      "ipAddress": "10.140.0.12",
      "environment": "PROD",
      "status": "Healthy",
      "metrics": { "cpu": 42, "ram": 58, "disk": 64 }
    }
  ]
  \`\`\`

### \`POST /api/v1/servers/{id}/test-ssh\`
Check active SSH tunnels, CPU states, and docker socket.
* **Authorization**: Bearer token (DevOps role minimum)
* **Response (200 OK)**:
  \`\`\`json
  {
    "server_id": "srv-01",
    "ssh_connected": true,
    "latency_ms": 28,
    "docker_installed": true,
    "available_disk_gb": 482.4,
    "status": "Healthy"
  }
  \`\`\`

---

## 3. Docker Controller Endpoints

### \`GET /api/v1/servers/{serverId}/docker/containers\`
Query local docker daemon socket over SSH tunnel.
* **Authorization**: Bearer token (DevOps/Developer role minimum)
* **Response (200 OK)**:
  \`\`\`json
  [
    {
      "id": "c-02",
      "name": "ops-console-frontend",
      "image": "nginx-ops-front:v1.2.9",
      "status": "running",
      "uptime": "15 hours"
    }
  ]
  \`\`\`

### \`POST /api/v1/servers/{serverId}/docker/containers/{containerName}/restart\`
Restart container on target host.
* **Authorization**: Bearer token (DevOps role minimum)
* **Response (200 OK)**:
  \`\`\`json
  {
    "containerName": "ops-console-frontend",
    "status": "restarting",
    "timestamp": "2026-06-15T18:59:00Z"
  }
  \`\`\`

---

## 4. Deployment Engine Endpoints

### \`POST /api/v1/deployments/trigger\`
Trigger live pipeline build & deploy.
* **Authorization**: Bearer token (Developer role minimum)
* **Request Body**:
  \`\`\`json
  {
    "applicationId": "app-01",
    "serverId": "srv-01",
    "environment": "PROD",
    "gitRefType": "branch",
    "gitRefValue": "main"
  }
  \`\`\`
* **Response (202 Accepted)**:
  \`\`\`json
  {
    "deploymentId": "dep-992",
    "status": "Pending",
    "log_socket_url": "wss://opsdeck.internal/api/v1/logs/stream/dep-992"
  }
  \`\`\`
`
};
