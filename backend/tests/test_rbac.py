"""RBAC enforcement smoke tests (Phase 10)."""
from app.config import settings


def test_admin_check_allows_admin(client, admin_headers):
    response = client.get(f"{settings.API_V1_STR}/auth/admin-check", headers=admin_headers)
    assert response.status_code == 200


def test_admin_check_blocks_viewer(client, viewer_headers):
    response = client.get(f"{settings.API_V1_STR}/auth/admin-check", headers=viewer_headers)
    assert response.status_code == 403


def test_viewer_cannot_update_user_role(client, viewer_headers):
    users = client.get(f"{settings.API_V1_STR}/users", headers=viewer_headers).json()["users"]
    target_id = users[0]["id"]
    response = client.patch(
        f"{settings.API_V1_STR}/users/{target_id}/role",
        headers=viewer_headers,
        json={"role": "Viewer"},
    )
    assert response.status_code == 403
