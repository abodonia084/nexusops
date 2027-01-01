"""Phase 9 read-side endpoint smoke tests (Phase 10)."""
from app.config import settings


def test_dashboard_summary(client, admin_headers):
    response = client.get(f"{settings.API_V1_STR}/dashboard/summary", headers=admin_headers)
    assert response.status_code == 200
    body = response.json()
    assert "counts" in body
    assert "servers" in body
    assert "recentDeployments" in body


def test_users_directory(client, viewer_headers):
    response = client.get(f"{settings.API_V1_STR}/users", headers=viewer_headers)
    assert response.status_code == 200
    body = response.json()
    assert body["total"] >= 4
    assert len(body["users"]) >= 4


def test_audit_logs_search(client, admin_headers):
    response = client.get(
        f"{settings.API_V1_STR}/audit-logs",
        headers=admin_headers,
        params={"query": "LOGIN", "limit": 10},
    )
    assert response.status_code == 200
    body = response.json()
    assert "logs" in body
    assert "actions" in body


def test_admin_can_update_role_and_self_demotion_blocked(client, admin_headers):
    users = client.get(f"{settings.API_V1_STR}/users", headers=admin_headers).json()["users"]
    admin_user = next(u for u in users if u["email"] == "admin@nexusops.internal")
    developer = next(u for u in users if u["email"] == "developer@nexusops.internal")

    demote_self = client.patch(
        f"{settings.API_V1_STR}/users/{admin_user['id']}/role",
        headers=admin_headers,
        json={"role": "Viewer"},
    )
    assert demote_self.status_code == 422

    original_role = developer["role"]
    new_role = "DevOps" if original_role != "DevOps" else "Developer"
    update = client.patch(
        f"{settings.API_V1_STR}/users/{developer['id']}/role",
        headers=admin_headers,
        json={"role": new_role},
    )
    assert update.status_code == 200
    assert update.json()["role"] == new_role

    client.patch(
        f"{settings.API_V1_STR}/users/{developer['id']}/role",
        headers=admin_headers,
        json={"role": original_role},
    )
