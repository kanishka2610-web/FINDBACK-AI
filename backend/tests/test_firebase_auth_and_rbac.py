from __future__ import annotations

from collections.abc import Iterator
from typing import Any
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from firebase_admin import auth as fb_auth

from app.main import create_app


class FakeDocSnapshot:
    def __init__(self, doc_id: str, data: dict[str, Any] | None) -> None:
        self.id = doc_id
        self._data = data

    @property
    def exists(self) -> bool:
        return self._data is not None

    def to_dict(self) -> dict[str, Any] | None:
        return dict(self._data) if self._data is not None else None


class FakeDocumentRef:
    def __init__(self, store: dict[str, dict[str, Any]], doc_id: str) -> None:
        self._store = store
        self._doc_id = doc_id

    def get(self) -> FakeDocSnapshot:
        return FakeDocSnapshot(self._doc_id, self._store.get(self._doc_id))

    def set(self, data: dict[str, Any], merge: bool = False) -> None:
        if merge and self._doc_id in self._store:
            self._store[self._doc_id] = {**self._store[self._doc_id], **data}
        else:
            self._store[self._doc_id] = dict(data)

    def collection(self, sub_name: str) -> FakeCollectionRef:
        sub_key = f"{self._doc_id}/{sub_name}"
        if sub_key not in self._store:
            self._store[sub_key] = {}
        return FakeCollectionRef(self._store[sub_key])


class FakeCollectionRef:
    def __init__(self, store: dict[str, Any]) -> None:
        self._store = store

    def document(self, doc_id: str) -> FakeDocumentRef:
        return FakeDocumentRef(self._store, doc_id)

    def add(self, data: dict[str, Any]) -> tuple[None, FakeDocumentRef]:
        doc_id = f"auto_{len(self._store) + 1}"
        self._store[doc_id] = dict(data)
        return None, FakeDocumentRef(self._store, doc_id)

    def limit(self, _count: int) -> FakeCollectionRef:
        return self

    def stream(self) -> list[FakeDocSnapshot]:
        return [FakeDocSnapshot(k, v) for k, v in self._store.items() if isinstance(v, dict)]


class FakeFirestoreClient:
    def __init__(self) -> None:
        self.collections: dict[str, dict[str, Any]] = {
            "users": {},
            "audit_logs": {},
        }

    def collection(self, name: str) -> FakeCollectionRef:
        if name not in self.collections:
            self.collections[name] = {}
        return FakeCollectionRef(self.collections[name])


@pytest.fixture
def fake_db() -> FakeFirestoreClient:
    return FakeFirestoreClient()


@pytest.fixture
def client(fake_db: FakeFirestoreClient) -> Iterator[TestClient]:
    app = create_app()
    with (
        patch("app.core.firebase.init_firebase_admin", return_value=None),
        patch("app.core.security.get_firestore_client", return_value=fake_db),
        patch("app.services.user_service.get_firestore_client", return_value=fake_db),
        patch("app.api.v1.admin.get_firestore_client", return_value=fake_db),
    ):
        with TestClient(app) as test_client:
            yield test_client


def test_health_endpoint(client: TestClient) -> None:
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.json()["data"]["status"] == "ok"
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert res.headers.get("x-frame-options") == "DENY"
    assert res.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert "camera=(self)" in (res.headers.get("permissions-policy") or "")


def test_missing_bearer_token_returns_401(client: TestClient) -> None:
    res = client.get("/api/v1/users/me")
    assert res.status_code == 401
    assert res.json()["detail"]["code"] == "UNAUTHORIZED"


def test_expired_token_returns_session_expired(client: TestClient) -> None:
    with patch(
        "app.core.security.verify_firebase_id_token",
        side_effect=fb_auth.ExpiredIdTokenError("expired", None),
    ):
        res = client.get(
            "/api/v1/users/me",
            headers={"Authorization": "Bearer expired-jwt"},
        )
    assert res.status_code == 401
    assert res.json()["detail"]["code"] == "SESSION_EXPIRED"


def test_revoked_token_returns_session_revoked(client: TestClient) -> None:
    with patch(
        "app.core.security.verify_firebase_id_token",
        side_effect=fb_auth.RevokedIdTokenError("revoked"),
    ):
        res = client.get(
            "/api/v1/users/me",
            headers={"Authorization": "Bearer revoked-jwt"},
        )
    assert res.status_code == 401
    assert res.json()["detail"]["code"] == "SESSION_REVOKED"


def test_session_sync_creates_user_without_password_and_defaults_to_user_role(
    client: TestClient, fake_db: FakeFirestoreClient
) -> None:
    decoded = {
        "uid": "uid_101",
        "email": "alex@findback.ai",
        "email_verified": True,
        "name": "Alex Rivera",
        "picture": "https://example.com/a.png",
    }
    with patch("app.core.security.verify_firebase_id_token", return_value=decoded):
        res = client.post(
            "/api/v1/auth/session",
            headers={"Authorization": "Bearer valid-jwt"},
            json={"full_name": "Alex Rivera"},
        )

    assert res.status_code == 200
    data = res.json()["data"]
    assert data["uid"] == "uid_101"
    assert data["role"] == "user"
    assert data["full_name"] == "Alex Rivera"
    assert "created_at" in data
    assert "notification_preferences" in data
    assert "password" not in fake_db.collections["users"]["uid_101"]
    assert len(fake_db.collections["audit_logs"]) == 1


def test_user_cannot_supply_role_during_session_or_profile_update(
    client: TestClient,
) -> None:
    decoded = {"uid": "uid_102", "email": "user@findback.ai", "email_verified": True}
    with patch("app.core.security.verify_firebase_id_token", return_value=decoded):
        res_session = client.post(
            "/api/v1/auth/session",
            headers={"Authorization": "Bearer valid-jwt"},
            json={"role": "admin"},
        )
        assert res_session.status_code == 422

        res_patch = client.patch(
            "/api/v1/users/me",
            headers={"Authorization": "Bearer valid-jwt"},
            json={"role": "admin"},
        )
        assert res_patch.status_code == 422


def test_admin_route_rejects_standard_user_and_allows_admin(
    client: TestClient, fake_db: FakeFirestoreClient
) -> None:
    standard_claims = {"uid": "uid_user", "email": "u@findback.ai"}
    with patch("app.core.security.verify_firebase_id_token", return_value=standard_claims):
        denied = client.get(
            "/api/v1/admin/users",
            headers={"Authorization": "Bearer user-jwt"},
        )
    assert denied.status_code == 403

    admin_claims = {"uid": "uid_admin", "email": "admin@findback.ai", "role": "admin"}
    fake_db.collections["users"]["uid_user"] = {
        "uid": "uid_user",
        "full_name": "Regular User",
        "email": "u@findback.ai",
        "role": "user",
        "created_at": "2026-12-10T00:00:00Z",
    }
    with (
        patch("app.core.security.verify_firebase_id_token", return_value=admin_claims),
        patch("app.services.user_service.fb_auth.set_custom_user_claims", MagicMock()),
    ):
        allowed = client.get(
            "/api/v1/admin/users",
            headers={"Authorization": "Bearer admin-jwt"},
        )
        assert allowed.status_code == 200

        promoted = client.patch(
            "/api/v1/admin/users/uid_user/role",
            headers={"Authorization": "Bearer admin-jwt"},
            json={"role": "admin"},
        )
        assert promoted.status_code == 200
        assert promoted.json()["data"]["role"] == "admin"


def test_fcm_token_registration(client: TestClient, fake_db: FakeFirestoreClient) -> None:
    decoded = {"uid": "uid_fcm", "email": "fcm@findback.ai"}
    with patch("app.core.security.verify_firebase_id_token", return_value=decoded):
        res = client.post(
            "/api/v1/users/me/fcm-token",
            headers={"Authorization": "Bearer valid-jwt"},
            json={"token": "fcm_device_token_1234567890_abcdef", "platform": "web"},
        )
    assert res.status_code == 200
    assert res.json()["data"]["registered"] is True
    assert "uid_fcm/fcm_tokens" in fake_db.collections["users"]


def test_session_sync_returns_503_with_cors_when_firestore_api_disabled() -> None:
    from google.api_core.exceptions import PermissionDenied

    failing_db = MagicMock()
    failing_db.collection.return_value.document.return_value.get.side_effect = PermissionDenied(
        "Cloud Firestore API has not been used in project findbackai-248b0 before or it is disabled."
    )
    app = create_app()
    decoded = {"uid": "uid_202", "email": "user202@findback.ai", "email_verified": True}
    with (
        patch("app.core.firebase.init_firebase_admin", return_value=None),
        patch("app.core.security.verify_firebase_id_token", return_value=decoded),
        patch("app.core.security.get_firestore_client", return_value=failing_db),
    ):
        with TestClient(app) as test_client:
            res = test_client.post(
                "/api/v1/auth/session",
                headers={
                    "Authorization": "Bearer valid-jwt",
                    "Origin": "http://localhost:5173",
                },
                json={},
            )

    assert res.status_code == 503
    assert res.headers.get("access-control-allow-origin") == "http://localhost:5173"
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == "FIRESTORE_UNAVAILABLE"


def test_session_sync_existing_user_login_updates_last_login(
    client: TestClient, fake_db: FakeFirestoreClient
) -> None:
    fake_db.collections["users"]["uid_existing"] = {
        "uid": "uid_existing",
        "full_name": "Existing Owner",
        "email": "existing@findback.ai",
        "role": "user",
        "created_at": "2026-12-09T12:00:00Z",
    }
    decoded = {
        "uid": "uid_existing",
        "email": "existing@findback.ai",
        "email_verified": True,
        "name": "Existing Owner",
    }
    with patch("app.core.security.verify_firebase_id_token", return_value=decoded):
        res = client.post(
            "/api/v1/auth/session",
            headers={"Authorization": "Bearer valid-jwt"},
            json={},
        )

    assert res.status_code == 200
    data = res.json()["data"]
    assert data["uid"] == "uid_existing"
    assert data["role"] == "user"
    assert "last_login_at" in fake_db.collections["users"]["uid_existing"]


def test_runtime_error_uninitialized_firebase_returns_clean_503(client: TestClient) -> None:
    with patch(
        "app.core.security.verify_firebase_id_token",
        side_effect=RuntimeError("Firebase Admin SDK is not initialized."),
    ):
        res = client.post(
            "/api/v1/auth/session",
            headers={
                "Authorization": "Bearer valid-jwt",
                "Origin": "http://localhost:5173",
            },
            json={},
        )

    assert res.status_code == 503
    assert res.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert res.json()["detail"]["code"] == "AUTH_UNAVAILABLE"

    with patch(
        "app.services.report_service.get_firestore_client",
        side_effect=RuntimeError("Firebase Admin SDK is not initialized."),
    ):
        public_res = client.get(
            "/api/reports",
            headers={"Origin": "http://localhost:5173"},
        )

    assert public_res.status_code == 503
    assert public_res.headers.get("access-control-allow-origin") == "http://localhost:5173"
    body = public_res.json()
    assert body["success"] is False
    assert body["error"]["code"] == "FIREBASE_NOT_INITIALIZED"


def test_lifespan_survives_malformed_firebase_credentials_without_crashing() -> None:
    with patch("app.main.init_firebase_admin", side_effect=ValueError("bad json")):
        app = create_app()
        with TestClient(app) as tc:
            res = tc.get("/api/v1/health")
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["status"] == "ok"
    assert data["firebaseInitError"] == "ValueError"


def test_unknown_api_routes_return_json_404_and_vercel_routing_config(client: TestClient) -> None:
    import json
    from pathlib import Path

    for path in ("/api", "/api/nonexistent-endpoint", "/api/v1/does-not-exist"):
        res = client.get(path)
        assert res.status_code == 404
        assert res.headers.get("content-type", "").startswith("application/json")
        assert res.json()["detail"] == "Not Found"

    repo_root = Path(__file__).resolve().parents[2]
    root_vercel = json.loads((repo_root / "vercel.json").read_text(encoding="utf-8"))
    assert root_vercel["services"]["backend"]["framework"] == "fastapi"
    assert root_vercel["services"]["frontend"]["framework"] == "vite"
    assert root_vercel["services"]["frontend"]["rewrites"] == [
        {"source": "/(.*)", "destination": "/index.html"}
    ]
    rewrites = root_vercel["rewrites"]
    assert rewrites[0] == {"source": "/api", "destination": {"service": "backend"}}
    assert rewrites[1] == {"source": "/api/(.*)", "destination": {"service": "backend"}}
    assert rewrites[-1] == {
        "source": "/(.*)",
        "destination": {"service": "frontend", "path": "/index.html"},
    }
