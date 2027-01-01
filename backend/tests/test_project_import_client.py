"""The import CLI must only upload an SSH key that the user named."""
import importlib.util
from pathlib import Path

import pytest

CLIENT_PATH = Path(__file__).resolve().parents[2] / "scripts" / "project_import" / "nexusops_client.py"


@pytest.fixture
def api():
    spec = importlib.util.spec_from_file_location("nexusops_client", CLIENT_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    client = module.NexusOpsClient()
    client._token = "test"
    client.posts = []

    def fake_request(method, path, body=None, *, auth=True):
        if method == "POST":
            client.posts.append(body)
            return 201, {"id": "new-server"}
        return 200, {"servers": [{"id": "known-server", "name": "known"}]}

    client._request = fake_request
    return client


def test_new_server_without_key_is_refused(api):
    with pytest.raises(RuntimeError, match="no SSH key was given"):
        api.upsert_server({"name": "new"}, name="new")
    assert api.posts == []


def test_new_server_uses_named_key(api, tmp_path):
    key = tmp_path / "deploy_key"
    key.write_text("key-content", encoding="utf-8")
    assert api.upsert_server({"name": "new"}, name="new", ssh_key_path=str(key)) == "new-server"
    assert api.posts[0]["sshPrivateKey"] == "key-content"


def test_existing_server_needs_no_key(api):
    assert api.upsert_server({"name": "known"}, name="known") == "known-server"
    assert api.posts == []
