# Document 6 - Database Design Document

This document defines a production-ready PostgreSQL relational schema, indexes, lookup/audit classification, and an Alembic migration roadmap.

---

## 6.1 Database Engine Selection
* **Database Engine**: PostgreSQL 16+
* **Rationale**: PostgreSQL offers excellent support for structured SQL, transaction isolation, performance indexing, and raw native array elements (e.g., tags lists `VARCHAR(50)[]`), making it ideal for managing relational server clusters and compliance logs.

---

## 6.2 SQL Tables Specification

### 1. Users Table (`users`)
Stores user accounts and credentials.
```sql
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
```

### 2. Servers Table (`servers`)
Stores host server telemetry configurations and credentials.
```sql
CREATE TABLE servers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    description TEXT,
    hostname VARCHAR(255) NOT NULL,
    ip_address VARCHAR(45) NOT NULL,
    ssh_port INTEGER NOT NULL DEFAULT 22,
    ssh_username VARCHAR(100) NOT NULL,
    ssh_encrypted_key TEXT NOT NULL, -- AES encrypted private key
    environment VARCHAR(20) NOT NULL CHECK (environment IN ('DEV', 'SIT', 'UAT', 'PROD')),
    tags VARCHAR(50)[], -- Native PG array type
    status VARCHAR(30) NOT NULL DEFAULT 'Healthy',
    cpu_usage_pct FLOAT DEFAULT 0.0,
    ram_usage_pct FLOAT DEFAULT 0.0,
    disk_usage_pct FLOAT DEFAULT 0.0,
    uptime VARCHAR(100) DEFAULT 'Offline',
    docker_status VARCHAR(30) DEFAULT 'Not Installed',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_servers_env ON servers(environment);
CREATE INDEX idx_servers_status ON servers(status);
```

### 3. Applications Table (`applications`)
Stores code-to-cloud mapping parameters.
```sql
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
```

### 4. Application-Server Map Table (`app_server_map`)
Resolves the many-to-many link between apps and compute hosts.
```sql
CREATE TABLE app_server_map (
    application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    server_id UUID NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    PRIMARY KEY (application_id, server_id)
);
CREATE INDEX idx_app_server_srv ON app_server_map(server_id);
```

### 5. Deployments Table (`deployments`)
Build job metadata and output records.
```sql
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
```

### 6. Environment Variables Table (`env_variables`)
Holds decrypted runtime keys injected during container rollout.
```sql
CREATE TABLE env_variables (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    environment VARCHAR(20) NOT NULL,
    env_key VARCHAR(255) NOT NULL,
    env_value TEXT NOT NULL, -- AES encrypted at rest if type = 'Secret'
    type VARCHAR(30) NOT NULL CHECK (type IN ('Normal', 'Secret')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_app_env_key UNIQUE (application_id, environment, env_key)
);
CREATE INDEX idx_env_vars_app_env ON env_variables(application_id, environment);
```

### 7. Audit Logs Table (`audit_logs`)
Stores platform compliance actions.
```sql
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
```

### 8. Alert Rules Table (`alert_rules`)
Stores resource usage monitor rules.
```sql
CREATE TABLE alert_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    metric VARCHAR(50) NOT NULL CHECK (metric IN ('CPU', 'RAM', 'Disk', 'Latency', 'FailureRate')),
    threshold FLOAT NOT NULL,
    comparison VARCHAR(30) NOT NULL CHECK (comparison IN ('greater_than', 'less_than')),
    duration_minutes INTEGER NOT NULL DEFAULT 5,
    channels VARCHAR(50)[] NOT NULL, -- e.g., ARRAY['slack', 'email']
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
```

### 9. Alert Incidents Table (`alert_incidents`)
Stores triggered incident history.
```sql
CREATE TABLE alert_incidents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_id UUID REFERENCES alert_rules(id) ON DELETE CASCADE,
    rule_name VARCHAR(150) NOT NULL,
    severity VARCHAR(20) NOT NULL CHECK (severity IN ('Warning', 'Critical')),
    resource VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
    resolved_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_incidents_resolved ON alert_incidents(is_resolved);
CREATE INDEX idx_incidents_created ON alert_incidents(created_at DESC);
```

### 10. Backups Table (`backups`)
Database/Application snapshot listings.
```sql
CREATE TABLE backups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID REFERENCES applications(id) ON DELETE CASCADE,
    application_name VARCHAR(150),
    database_name VARCHAR(150),
    type VARCHAR(30) NOT NULL CHECK (type IN ('Application', 'Database')),
    size VARCHAR(30) NOT NULL DEFAULT '0 B',
    status VARCHAR(30) NOT NULL CHECK (status IN ('Success', 'Failed', 'In Progress')),
    triggered_by VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_backups_created ON backups(created_at DESC);
```

---

## 6.3 Table Classifications

### Lookup & Reference Tables
* **`users`**: Source reference for authentication checks.
* **`servers`**: Core infrastructure references.
* **`applications`**: Core software component mappings.
* **`app_server_map`**: Association mapper.
* **`env_variables`**: Environment parameters store.
* **`alert_rules`**: Alarm threshold references.

### Operational Tables
* **`deployments`**: Records build activity, commit codes, and deployments.
* **`backups`**: Manages generated backup paths and sizing logs.
* **`alert_incidents`**: Tracks warnings and outages.

### Compliance / Audit Tables
* **`audit_logs`**: Strictly read-only data sink records for security tracking.

---

## 6.4 Database Migration Roadmap (Alembic)
To roll out the database schema sequentially:

1. **Initialize Alembic**: Run `alembic init alembic` inside the backend Python workspace folder.
2. **Environment configuration**: Edit `alembic.ini` and set `sqlalchemy.url` to match the target PostgreSQL connection string (sourced from environment variables).
3. **Database Models Registration**: Import SQLAlchemy models in `alembic/env.py` and assign `target_metadata = Base.metadata` to support autogenerate.
4. **Phase 1 Migration (Core Infrastructure)**:
   * Create tables: `users`, `servers`, `applications`, `app_server_map`.
   * Command: `alembic revision --autogenerate -m "create_core_infrastructure"`
   * Verify generated script and apply: `alembic upgrade head`.
5. **Phase 2 Migration (Operational Variables & Deployments)**:
   * Create tables: `deployments`, `env_variables`.
   * Command: `alembic revision --autogenerate -m "create_operational_and_secrets"`
   * Apply: `alembic upgrade head`.
6. **Phase 3 Migration (Monitoring, Backups & Compliance)**:
   * Create tables: `audit_logs`, `alert_rules`, `alert_incidents`, `backups`.
   * Command: `alembic revision --autogenerate -m "create_audit_monitoring_backups"`
   * Apply: `alembic upgrade head`.
