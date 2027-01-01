# Document 8 - Backend Architecture Document

This document provides the technical layout, folder structure, services, repositories, and authentication/authorization mechanisms for the Python FastAPI backend.

---

## 8.1 Folder Structure
We adopt a layered Clean Architecture structure:
```
app/
├── main.py                   # FastAPI entrypoint (middleware registration & routers setup)
├── config.py                 # Pydantic Settings (env variables, secret keys)
├── core/
│   ├── security.py           # JWT creation, password hashing, OAuth2 schemes
│   ├── rbac.py               # Dependency injectors checking role permissions
│   └── database.py           # SQLAlchemy sessionmaker & engine instantiation
├── models/
│   ├── Base.py               # Declarative declarative_base() metadata
│   ├── user.py               # SQLAlchemy User Model
│   ├── server.py             # SQLAlchemy Server Model
│   ├── application.py        # SQLAlchemy Application Model
│   ├── deployment.py         # SQLAlchemy Deployment Model
│   ├── env_variable.py       # SQLAlchemy EnvVariable Model
│   ├── backup.py             # SQLAlchemy Backup Model
│   ├── alert.py              # SQLAlchemy AlertRule / Incident Models
│   └── audit.py              # SQLAlchemy AuditLog Model
├── schemas/
│   ├── user.py               # Pydantic schemas for User (Base, Create, Response)
│   ├── server.py             # Pydantic schemas for Server
│   ├── application.py        # Pydantic schemas for Application
│   ├── deployment.py         # Pydantic schemas for Deployment
│   ├── env_variable.py       # Pydantic schemas for Environment Variables
│   ├── docker.py             # Pydantic schemas for Container/Image lists
│   └── auth.py               # Pydantic schemas for Login & Token exchange
├── repositories/
│   ├── base.py               # Generic CRUD SQLAlchemy abstraction
│   ├── user_repo.py          # User queries
│   ├── server_repo.py        # Server queries
│   ├── app_repo.py           # Application queries
│   ├── deployment_repo.py    # Deployment queries
│   └── secrets_repo.py       # Encrypted environment variable queries
├── services/
│   ├── server_service.py     # SSH tests (using paramiko), telemetry collection
│   ├── deploy_service.py     # Git cloning, docker image packaging, and SSH rollouts
│   ├── docker_service.py     # Target host Docker client triggers over SSH
│   └── secrets_service.py    # AES encryption/decryption at rest handlers
└── api/
    └── v1/
        ├── auth.py           # Authentication routes (login, token refresh)
        ├── servers.py        # Server routes
        ├── applications.py   # Application profiles and inline DevOps consoles
        ├── deployments.py    # Pipeline dispatcher routes
        ├── docker.py         # Direct container controllers
        └── secrets.py        # Encrypted constants routes
```

---

## 8.2 Architectural Layers & Modules

### 1. Model Declarations (SQLAlchemy ORM)
Standard class definitions mapped to Postgres database tables. Includes constraints, primary keys, and relationships.

### 2. Repositories (Data Access Layer)
Abstracts raw database SQL generation behind class repositories (using SQLAlchemy session queries), promoting testability.

### 3. Service Layer (Business Logic Layer)
Handles external integrations and business validations.
* **ServerService**: Leverages Python `paramiko` to open SSH shell tunnels and execute diagnostics (`uname -a`, checking `/var/run/docker.sock`, pulling CPU/RAM cores stats).
* **DockerService**: Communicates with the docker engine daemon socket on target servers over SSH tunnels using Python `docker` SDK client bindings.
* **DeployService**: Spawns background tasks. Clones repositories using `git`, builds Docker images locally, pushes built layers to registry, accesses host server SSH commands to spin up container reloads, and probes endpoints for post-release sanity checks.
* **SecretsService**: Encrypts and decrypts secret environment variables using PyCryptodome's `AES-256-GCM` or `AES-256-CBC` encryption before database persistence.

### 4. DTO Schemas (Pydantic Layer)
Pydantic v2 DTO classes parsing JSON request parameters, filtering output attributes, and running custom validators.

---

## 8.3 Authentication Architecture
* **Protocol**: OAuth2 Password Flow returning JSON Web Tokens (JWT).
* **Password Hashing**: Passwords are saved hashed with `bcrypt` (using `passlib.context`).
* **JWT Token Validation**:
  1. User posts credentials to `/api/v1/auth/login`.
  2. Backend validates hashes and issues a signed JWT containing sub (User UUID) and role clearances in the payload claims.
  3. Subsequent routes require standard bearer token headers: `Authorization: Bearer <JWT_TOKEN>`.
  4. Middleware decodes and verifies tokens using signature validation rules.

---

## 8.4 Authorization Architecture (RBAC)
FastAPI utilizes Dependency Injection (`Depends`) to enforce role clearances:

```python
# app/core/rbac.py
from fastapi import HTTPException, Depends, status
from app.core.security import get_current_user
from app.models.user import User

class RoleChecker:
    def __init__(self, allowed_roles: list[str]):
        self.allowed_roles = allowed_roles

    def __call__(self, current_user: User = Depends(get_current_user)):
        if current_user.role not in self.allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission Denied: Lacks required clearance role from list {self.allowed_roles}"
            )
        return current_user

# Usage in Router Endpoints:
# router.post("/servers", dependencies=[Depends(RoleChecker(["Admin", "DevOps"]))])
```
Clearance criteria are mapped across the routes to match the PRD policies.
