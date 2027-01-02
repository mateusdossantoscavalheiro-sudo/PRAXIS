"""Tests for PRAXIS login-page account creation/deletion, RBAC, loopback guard, and session revocation."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pytest

MES_DIR = Path(__file__).resolve().parent.parent
if str(MES_DIR) not in sys.path:
    sys.path.insert(0, str(MES_DIR))

import app as praxis_app  # noqa: E402
import auth as praxis_auth  # noqa: E402
import database as praxis_db  # noqa: E402


@pytest.fixture()
def isolated_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_praxis_mes.db"
    monkeypatch.setenv("MES_DB_PATH", str(db_file))
    monkeypatch.setenv("SECRET_KEY", "test-secret-key-not-for-prod")
    praxis_auth.reset_rate_limits()
    praxis_db.init_db()
    monkeypatch.setattr(praxis_app.mqtt_bridge, "start", lambda: None)
    monkeypatch.setattr(praxis_app.mqtt_bridge, "stop", lambda: None)
    monkeypatch.setattr(praxis_app.mqtt_bridge, "publish_work_order", lambda payload: None)
    monkeypatch.setattr(praxis_app.mqtt_bridge, "publish_packml_command", lambda asset_id, cmd: None)
    return db_file


def test_loopback_blocks_remote_and_proxy_headers(isolated_env: Path) -> None:
    local = TestClient(praxis_app.app, client=("127.0.0.1", 50000))
    ipv6_local = TestClient(praxis_app.app, client=("::1", 50000))
    remote = TestClient(praxis_app.app, client=("198.51.100.25", 50000))

    assert local.get("/api/auth/me").json()["local_registration_enabled"] is True
    assert ipv6_local.get("/api/auth/me").json()["local_registration_enabled"] is True
    assert remote.get("/api/auth/me").json()["local_registration_enabled"] is False
    assert (
        local.get("/api/auth/me", headers={"CF-Connecting-IP": "203.0.113.10"})
        .json()["local_registration_enabled"]
        is False
    )
    assert (
        local.get("/api/auth/me", headers={"X-Forwarded-For": "203.0.113.10"})
        .json()["local_registration_enabled"]
        is False
    )
    assert (
        local.get("/api/auth/me", headers={"Forwarded": "for=203.0.113.10"})
        .json()["local_registration_enabled"]
        is False
    )

    for hdr in (
        {"CF-Connecting-IP": "203.0.113.10"},
        {"X-Forwarded-For": "198.51.100.4"},
        {"Forwarded": "for=198.51.100.4"},
    ):
        assert local.get("/local-admin", headers=hdr).status_code == 403
        assert (
            local.post(
                "/api/auth/register",
                json={"username": "blocked_u", "password": "Password!1", "role": "viewer"},
                headers=hdr,
            ).status_code
            == 403
        )
        assert (
            local.post(
                "/api/auth/delete-self",
                json={"username": "blocked_u", "password": "Password!1"},
                headers=hdr,
            ).status_code
            == 403
        )

    assert (
        remote.post(
            "/api/auth/register",
            json={"username": "remote_u", "password": "Password!1", "role": "viewer"},
        ).status_code
        == 403
    )
    assert (
        remote.post(
            "/api/auth/delete-self",
            json={"username": "remote_u", "password": "Password!1"},
        ).status_code
        == 403
    )


def test_register_validation_and_local_admin_compat(isolated_env: Path) -> None:
    local = TestClient(praxis_app.app, client=("127.0.0.1", 50001))

    # Validation checks
    assert (
        local.post("/api/auth/register", json={"username": "ab", "password": "Password!1"}).status_code
        == 400
    )
    assert (
        local.post("/api/auth/register", json={"username": "valid_u", "password": "123"}).status_code
        == 400
    )
    assert (
        local.post(
            "/api/auth/register",
            json={"username": "valid_u", "password": "Password!1", "role": "superuser"},
        ).status_code
        == 400
    )

    # Default role on /api/auth/register is viewer
    r1 = local.post("/api/auth/register", json={"username": "dromos_ro", "password": "Password!1"})
    assert r1.status_code == 200
    assert r1.json() == {"created": True, "username": "dromos_ro", "role": "viewer"}

    # Duplicate returns 409
    r_dup = local.post("/api/auth/register", json={"username": "dromos_ro", "password": "Password!1"})
    assert r_dup.status_code == 409

    # /local-admin page includes viewer role and /admin/register defaults to operator
    page = local.get("/local-admin")
    assert page.status_code == 200
    assert 'value="viewer"' in page.text

    r_legacy = local.post(
        "/admin/register", json={"username": "nexus_bot", "password": "Password!1"}
    )
    assert r_legacy.status_code == 200
    assert r_legacy.json()["role"] == "operator"


def test_delete_self_last_admin_guard_and_session_revocation(isolated_env: Path) -> None:
    local = TestClient(praxis_app.app, client=("127.0.0.1", 50002))
    viewer_session = TestClient(praxis_app.app, client=("127.0.0.1", 50003))

    assert (
        local.post(
            "/api/auth/register",
            json={"username": "adm1", "password": "AdminPassword!1", "role": "admin"},
        ).status_code
        == 200
    )
    assert (
        local.post(
            "/api/auth/register",
            json={"username": "dromos_v", "password": "ViewerPassword!1", "role": "viewer"},
        ).status_code
        == 200
    )

    # Cannot delete the last remaining admin
    assert (
        local.post("/api/auth/delete-self", json={"username": "adm1", "password": "AdminPassword!1"}).status_code
        == 409
    )

    # Adding a second admin allows deleting one of them
    assert (
        local.post(
            "/api/auth/register",
            json={"username": "adm2", "password": "AdminPassword!2", "role": "admin"},
        ).status_code
        == 200
    )
    assert (
        local.post("/api/auth/delete-self", json={"username": "adm2", "password": "AdminPassword!2"}).status_code
        == 200
    )
    # Now adm1 is once again the last remaining admin
    assert (
        local.post("/api/auth/delete-self", json={"username": "adm1", "password": "AdminPassword!1"}).status_code
        == 409
    )

    # Wrong password rejected
    assert (
        local.post("/api/auth/delete-self", json={"username": "dromos_v", "password": "wrong"}).status_code
        == 401
    )

    # Log in as viewer, confirm active session works
    assert (
        viewer_session.post(
            "/api/auth/login", json={"username": "dromos_v", "password": "ViewerPassword!1"}
        ).status_code
        == 200
    )
    assert viewer_session.get("/api/dashboard").status_code == 200
    assert viewer_session.get("/api/auth/me").json()["authenticated"] is True

    # Delete viewer -> existing cookie is immediately revoked
    assert (
        local.post(
            "/api/auth/delete-self",
            json={"username": "dromos_v", "password": "ViewerPassword!1"},
        ).status_code
        == 200
    )
    assert viewer_session.get("/api/dashboard").status_code == 401
    assert viewer_session.get("/api/auth/me").json()["authenticated"] is False

    # Re-creating the same username must NOT revive the old cookie (uid changed)
    assert (
        local.post(
            "/api/auth/register",
            json={"username": "dromos_v", "password": "NewPassword!1", "role": "viewer"},
        ).status_code
        == 200
    )
    assert viewer_session.get("/api/dashboard").status_code == 401

    # Self-delete while signed in clears the session cookie
    assert (
        viewer_session.post(
            "/api/auth/login", json={"username": "dromos_v", "password": "NewPassword!1"}
        ).status_code
        == 200
    )
    assert (
        viewer_session.post(
            "/api/auth/delete-self",
            json={"username": "dromos_v", "password": "NewPassword!1"},
        ).status_code
        == 200
    )
    assert "praxis_session" not in viewer_session.cookies


def test_viewer_is_read_only_and_operator_can_write(isolated_env: Path) -> None:
    viewer = TestClient(praxis_app.app, client=("127.0.0.1", 50004))
    operator = TestClient(praxis_app.app, client=("127.0.0.1", 50005))

    viewer.post(
        "/api/auth/register",
        json={"username": "dromos_ro", "password": "Password!1", "role": "viewer"},
    )
    operator.post(
        "/api/auth/register",
        json={"username": "nexus_op", "password": "Password!1", "role": "operator"},
    )

    assert (
        viewer.post("/api/auth/login", json={"username": "dromos_ro", "password": "Password!1"}).status_code
        == 200
    )
    assert (
        operator.post("/api/auth/login", json={"username": "nexus_op", "password": "Password!1"}).status_code
        == 200
    )

    # Viewer can read dashboard & genealogy (404 = not found, not 403)
    assert viewer.get("/api/dashboard").status_code == 200
    assert viewer.get("/api/genealogy/SN-NONEXISTENT").status_code == 404

    # Viewer cannot mutate work orders or send PackML commands
    assert (
        viewer.post("/api/work-orders", json={"recipe_id": "REC-FUR-01", "target_qty": 2}).status_code
        == 403
    )
    assert viewer.delete("/api/work-orders/OP-0001").status_code == 403
    assert (
        viewer.post(
            "/api/work-orders/OP-0001/close",
            json={"status": "ABORTED", "reason": "TEST_REASON"},
        ).status_code
        == 403
    )
    assert (
        viewer.post("/api/assets/cnc_01/command", json={"command": "ABORT"}).status_code
        == 403
    )

    # Operator can create work orders
    op_wo = operator.post("/api/work-orders", json={"recipe_id": "REC-FUR-01", "target_qty": 2})
    assert op_wo.status_code == 200
    assert op_wo.json()["work_order_id"] == "OP-0001"


def test_login_rate_limiting_clears_on_success(isolated_env: Path) -> None:
    local = TestClient(praxis_app.app, client=("127.0.0.1", 50006))
    local.post(
        "/api/auth/register",
        json={"username": "rl_user", "password": "CorrectPassword!1", "role": "viewer"},
    )

    for _ in range(5):
        r = local.post("/api/auth/login", json={"username": "rl_user", "password": "wrong"})
        assert r.status_code == 401

    assert (
        local.post("/api/auth/login", json={"username": "rl_user", "password": "wrong"}).status_code
        == 429
    )

    praxis_auth.reset_rate_limits()
    assert (
        local.post(
            "/api/auth/login", json={"username": "rl_user", "password": "CorrectPassword!1"}
        ).status_code
        == 200
    )
    # Successful login cleared bucket, so another wrong attempt starts fresh (401, not 429)
    assert (
        local.post("/api/auth/login", json={"username": "rl_user", "password": "wrong"}).status_code
        == 401
    )
