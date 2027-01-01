# Document 7 - Entity-Relationship Diagram (ERD)

This document visualizes the relationships, cardinality, and keys between the database tables.

```mermaid
erDiagram
    users {
        uuid id PK
        varchar username UK
        varchar email UK
        varchar hashed_password
        varchar role
        boolean is_active
        timestamp created_at
        timestamp updated_at
    }

    servers {
        uuid id PK
        varchar name
        text description
        varchar hostname
        varchar ip_address
        integer ssh_port
        varchar ssh_username
        text ssh_encrypted_key
        varchar environment
        varchar_array tags
        varchar status
        float cpu_usage_pct
        float ram_usage_pct
        float disk_usage_pct
        varchar uptime
        varchar docker_status
        timestamp created_at
    }

    applications {
        uuid id PK
        varchar name UK
        text description
        varchar repository_url
        varchar application_type
        varchar default_branch
        varchar dockerfile_location
        varchar build_command
        varchar start_command
        varchar health_check_url
        varchar_array tags
        timestamp created_at
    }

    app_server_map {
        uuid application_id PK,FK
        uuid server_id PK,FK
    }

    deployments {
        uuid id PK
        uuid application_id FK
        uuid server_id FK
        varchar environment
        varchar status
        varchar git_ref_type
        varchar git_ref_value
        varchar commit_hash
        text commit_message
        varchar author
        integer duration_ms
        varchar deployed_by
        timestamp created_at
    }

    env_variables {
        uuid id PK
        uuid application_id FK
        varchar environment
        varchar env_key
        text env_value
        varchar type
        timestamp created_at
    }

    alert_rules {
        uuid id PK
        varchar name
        varchar metric
        float threshold
        varchar comparison
        integer duration_minutes
        varchar_array channels
        boolean is_enabled
        timestamp created_at
    }

    alert_incidents {
        uuid id PK
        uuid rule_id FK
        varchar rule_name
        varchar severity
        varchar resource
        text message
        boolean is_resolved
        timestamp resolved_at
        timestamp created_at
    }

    backups {
        uuid id PK
        uuid application_id FK
        varchar application_name
        varchar database_name
        varchar type
        varchar size
        varchar status
        varchar triggered_by
        timestamp created_at
    }

    audit_logs {
        uuid id PK
        varchar user_id
        varchar username
        varchar role
        varchar action
        varchar resource
        text details
        varchar ip_address
        timestamp created_at
    }

    applications ||--o{ app_server_map : "deploys to"
    servers ||--o{ app_server_map : "hosts"
    applications ||--o{ deployments : "releases"
    servers ||--o{ deployments : "hosts releases"
    applications ||--o{ env_variables : "configures"
    alert_rules ||--o{ alert_incidents : "triggers"
    applications ||--o{ backups : "backs up"
```

---

## 7.1 Relationship Cardinality Details
1. **Applications and Servers (Many-to-Many)**: Managed via `app_server_map`. An application can be deployed across multiple servers (e.g. for high-availability production edge/worker nodes), and a server hosts multiple applications.
2. **Applications to Deployments (One-to-Many)**: Each application holds a history of deployment builds.
3. **Servers to Deployments (One-to-Many)**: A server node receives many historical deployment updates.
4. **Applications to Environment Variables (One-to-Many)**: An application has zero to many environment key-value pairs representing custom configs across stages.
5. **Alert Rules to Incidents (One-to-Many)**: An enabled monitoring rule triggers historical incident alarms during threshold violations.
6. **Applications to Backups (One-to-Many)**: Applications have historical application-directory or database backups.
