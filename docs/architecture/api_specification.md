# Document 9 - API Specification Document

This document provides OpenAPI-style specifications for the REST endpoints.

---

## 9.1 Authentication Routers

### `POST /api/v1/auth/login`
Authenticates credentials and returns access/refresh JWT tokens.
* **Auth Scope**: Public
* **Request Schema (application/json)**:
  ```json
  {
    "type": "object",
    "required": ["username", "password"],
    "properties": {
      "username": { "type": "string", "format": "email", "example": "sarah.dev@company.internal" },
      "password": { "type": "string", "minLength": 8, "example": "PasswordVal123" }
    }
  }
  ```
* **Response Schema (200 OK)**:
  ```json
  {
    "type": "object",
    "properties": {
      "access_token": { "type": "string" },
      "refresh_token": { "type": "string" },
      "token_type": { "type": "string", "example": "bearer" },
      "user": {
        "type": "object",
        "properties": {
          "id": { "type": "string", "format": "uuid" },
          "username": { "type": "string" },
          "role": { "type": "string", "enum": ["Admin", "DevOps", "Developer", "Viewer"] }
        }
      }
    }
  }
  ```
* **Error Responses**:
  * **401 Unauthorized**:
    ```json
    { "detail": "Unauthorized credentials. Entity validation descriptor does not match." }
    ```

---

## 9.2 Server Management Routers

### `GET /api/v1/servers`
Fetches all servers registered in the network database.
* **Auth Scope**: Bearer Token (`Admin`, `DevOps`, `Developer`, `Viewer`)
* **Response Schema (200 OK)**:
  ```json
  {
    "type": "array",
    "items": {
      "type": "object",
      "properties": {
        "id": { "type": "string", "format": "uuid" },
        "name": { "type": "string" },
        "hostname": { "type": "string" },
        "ipAddress": { "type": "string" },
        "sshPort": { "type": "integer" },
        "sshUsername": { "type": "string" },
        "environment": { "type": "string" },
        "tags": { "type": "array", "items": { "type": "string" } },
        "status": { "type": "string" },
        "metrics": {
          "type": "object",
          "properties": {
            "cpu": { "type": "number" },
            "ram": { "type": "number" },
            "disk": { "type": "number" },
            "dockerStatus": { "type": "string" }
          }
        }
      }
    }
  }
  ```

### `POST /api/v1/servers/{id}/test-ssh`
Triggers direct Paramiko connection diagnostics.
* **Auth Scope**: Bearer Token (`Admin`, `DevOps`)
* **Response Schema (200 OK)**:
  ```json
  {
    "type": "object",
    "properties": {
      "server_id": { "type": "string" },
      "ssh_connected": { "type": "boolean" },
      "latency_ms": { "type": "integer" },
      "docker_installed": { "type": "boolean" },
      "status": { "type": "string" }
    }
  }
  ```
* **Error Responses**:
  * **403 Forbidden**: Lacks DevOps/Admin privileges.
  * **504 Gateway Timeout**: SSH Dial connection timed out.

---

## 9.3 Application Profiling Routers

### `POST /api/v1/applications`
Creates an application registry mapping.
* **Auth Scope**: Bearer Token (`Admin`, `DevOps`, `Developer`)
* **Request Schema (application/json)**:
  ```json
  {
    "type": "object",
    "required": ["name", "repositoryUrl", "applicationType", "servers", "environments"],
    "properties": {
      "name": { "type": "string" },
      "description": { "type": "string" },
      "repositoryUrl": { "type": "string", "format": "uri" },
      "applicationType": { "type": "string" },
      "defaultBranch": { "type": "string", "default": "main" },
      "dockerfileLocation": { "type": "string", "default": "./Dockerfile" },
      "buildCommand": { "type": "string" },
      "startCommand": { "type": "string" },
      "healthCheckUrl": { "type": "string" },
      "servers": { "type": "array", "items": { "type": "string", "format": "uuid" } },
      "environments": { "type": "array", "items": { "type": "string" } }
    }
  }
  ```
* **Response Schema (251 Created)**: Returns the complete created Application object with database UUID.

---

## 9.4 Docker Orchestration Routers

### `GET /api/v1/servers/{serverId}/docker/containers`
Queries target docker daemon over SSH tunnel.
* **Auth Scope**: Bearer Token (`Admin`, `DevOps`, `Developer`, `Viewer`)
* **Response (200 OK)**:
  ```json
  {
    "type": "array",
    "items": {
      "type": "object",
      "properties": {
        "id": { "type": "string" },
        "name": { "type": "string" },
        "image": { "type": "string" },
        "status": { "type": "string", "enum": ["running", "stopped", "restarting"] },
        "ports": { "type": "string" },
        "cpuPercent": { "type": "number" },
        "memoryUsage": { "type": "string" }
      }
    }
  }
  ```

### `POST /api/v1/servers/{serverId}/docker/containers/{containerName}/action`
Executes Container process signals (start/stop/restart).
* **Auth Scope**: Bearer Token (`Admin`, `DevOps`)
* **Request Schema**:
  ```json
  {
    "type": "object",
    "required": ["action"],
    "properties": {
      "action": { "type": "string", "enum": ["start", "stop", "restart"] }
    }
  }
  ```
* **Response (200 OK)**:
  ```json
  {
    "type": "object",
    "properties": {
      "containerName": { "type": "string" },
      "status": { "type": "string" },
      "timestamp": { "type": "string", "format": "date-time" }
    }
  }
  ```

---

## 9.5 Environment Variable / Secrets Routers

### `POST /api/v1/secrets`
Saves variable metadata. "Secret" types are encrypted using AES-256 before write.
* **Auth Scope**: Bearer Token (`Admin`, `DevOps`, `Developer`)
* **Request Schema**:
  ```json
  {
    "type": "object",
    "required": ["applicationId", "environment", "key", "value", "type"],
    "properties": {
      "applicationId": { "type": "string", "format": "uuid" },
      "environment": { "type": "string" },
      "key": { "type": "string", "pattern": "^[A-Z0-9_]+$" },
      "value": { "type": "string" },
      "type": { "type": "string", "enum": ["Normal", "Secret"] }
    }
  }
  ```

### `GET /api/v1/secrets/{id}/reveal`
Decrypts and returns the raw secret variable value.
* **Auth Scope**: Bearer Token (`Admin`, `DevOps`)
* **Response (200 OK)**:
  ```json
  {
    "type": "object",
    "properties": {
      "id": { "type": "string" },
      "key": { "type": "string" },
      "value": { "type": "string" }
    }
  }
  ```
* **Error Responses**:
  * **403 Forbidden**: Role lacks decryption privileges.

---

## 9.6 Deployment Engines Endpoints

### `POST /api/v1/deployments/trigger`
Dispatches build agent background deployment pipelines.
* **Auth Scope**: Bearer Token (`Admin`, `DevOps`, `Developer`)
* **Request Schema**:
  ```json
  {
    "type": "object",
    "required": ["applicationId", "serverId", "gitRefValue"],
    "properties": {
      "applicationId": { "type": "string", "format": "uuid" },
      "serverId": { "type": "string", "format": "uuid" },
      "gitRefType": { "type": "string", "enum": ["branch", "tag", "commit"], "default": "branch" },
      "gitRefValue": { "type": "string" }
    }
  }
  ```
* **Response (202 Accepted)**:
  ```json
  {
    "type": "object",
    "properties": {
      "deploymentId": { "type": "string", "format": "uuid" },
      "status": { "type": "string", "example": "Pending" },
      "log_stream_url": { "type": "string", "example": "ws://api.nexusops.internal/v1/deployments/logs/ws/dep-99" }
    }
  }
  ```

### `GET /api/v1/deployments/logs/ws/{deploymentId}`
WebSocket endpoint for real-time streaming of VCS cloning, packages check, Trivy vulnerabilities audits, and host container hot reload output stdout logs.
