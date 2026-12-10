from __future__ import annotations

from collections.abc import Iterator
from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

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
    def __init__(self, store: dict[str, Any], doc_id: str) -> None:
        self._store = store
        self._doc_id = doc_id

    def get(self) -> FakeDocSnapshot:
        return FakeDocSnapshot(self._doc_id, self._store.get(self._doc_id))

    def set(self, data: dict[str, Any], merge: bool = False) -> None:
        if merge and self._doc_id in self._store:
            self._store[self._doc_id] = {**self._store[self._doc_id], **data}
        else:
            self._store[self._doc_id] = dict(data)

    def delete(self) -> None:
        self._store.pop(self._doc_id, None)
        self._store.pop(f"{self._doc_id}/private_clues", None)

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
        doc_id = f"log_{len(self._store) + 1}"
        self._store[doc_id] = dict(data)
        return None, FakeDocumentRef(self._store, doc_id)

    def stream(self) -> list[FakeDocSnapshot]:
        return [
            FakeDocSnapshot(k, v)
            for k, v in self._store.items()
            if "/" not in k and isinstance(v, dict)
        ]


class FakeFirestore:
    def __init__(self) -> None:
        self.collections: dict[str, dict[str, Any]] = {
            "users": {},
            "lost_reports": {},
            "found_reports": {},
            "audit_logs": {},
        }

    def collection(self, name: str) -> FakeCollectionRef:
        if name not in self.collections:
            self.collections[name] = {}
        return FakeCollectionRef(self.collections[name])


@pytest.fixture
def fake_db() -> FakeFirestore:
    return FakeFirestore()


@pytest.fixture
def client(fake_db: FakeFirestore) -> Iterator[TestClient]:
    app = create_app()
    with (
        patch("app.core.firebase.init_firebase_admin", return_value=None),
        patch("app.core.security.get_firestore_client", return_value=fake_db),
        patch("app.services.user_service.get_firestore_client", return_value=fake_db),
        patch("app.services.report_service.get_firestore_client", return_value=fake_db),
    ):
        with TestClient(app) as tc:
            yield tc


def _valid_payload(category: str = "mobile_phones") -> dict[str, Any]:
    return {
        "title": "Midnight iPhone 15 Pro",
        "category": category,
        "public_description": "Dropped near 123 Main Street transit gate. Call 555-123-4567.",
        "identifying_marks": "Hairline scratch near camera bezel",
        "event_timestamp": "2026-12-09T14:30:00Z",
        "location": {
            "lat": 37.7749,
            "lng": -122.4194,
            "address_label": "123 Main Street, Civic Center",
        },
        "image_urls": ["https://firebasestorage.googleapis.com/v0/b/demo/o/phone.jpg"],
        "private_clues": [
            {"id": "c1", "label": "Lockscreen wallpaper", "value": "Orange sunset dog photo"}
        ],
    }


def test_create_lost_and_found_reports_enforce_auth_and_privacy(
    client: TestClient, fake_db: FakeFirestore
) -> None:
    unauth = client.post("/api/reports/lost", json=_valid_payload())
    assert unauth.status_code == 401

    owner_claims = {"uid": "owner_1", "email": "owner@findback.ai", "name": "Owner One"}
    with patch("app.core.security.verify_firebase_id_token", return_value=owner_claims):
        lost_res = client.post(
            "/api/reports/lost",
            headers={"Authorization": "Bearer tok"},
            json=_valid_payload("mobile_phones"),
        )
        found_res = client.post(
            "/api/reports/found",
            headers={"Authorization": "Bearer tok"},
            json=_valid_payload("jewellery"),
        )

    assert lost_res.status_code == 201
    assert found_res.status_code == 201

    lost_data = lost_res.json()["data"]
    assert lost_data["category"] == "mobile_phones"
    # Home street address & phone number redacted publicly
    assert "123 Main Street" not in lost_data["public_description"]
    assert "555-123-4567" not in lost_data["public_description"]
    assert "123 Main Street" not in lost_data["location"]["address_label"]
    # Public coordinates are fuzzed relative to exact input
    assert (lost_data["location"]["lat"], lost_data["location"]["lng"]) != (37.7749, -122.4194)

    # Public document in Firestore must not contain private_clues
    stored_public = fake_db.collections["lost_reports"][lost_data["id"]]
    assert "private_clues" not in stored_public


def test_list_reports_pagination_filtering_and_secret_isolation(
    client: TestClient,
) -> None:
    owner_claims = {"uid": "owner_1", "email": "owner@findback.ai"}
    with patch("app.core.security.verify_firebase_id_token", return_value=owner_claims):
        for cat in ("wallets", "keys", "clothing", "accessories"):
            r = client.post(
                "/api/reports/lost",
                headers={"Authorization": "Bearer tok"},
                json=_valid_payload(cat),
            )
            assert r.status_code == 201

    page1 = client.get("/api/reports?page=1&limit=2")
    assert page1.status_code == 200
    body = page1.json()["data"]
    assert len(body["items"]) == 2
    assert body["total"] == 4
    assert body["total_pages"] == 2
    for item in body["items"]:
        assert item["private_clues"] is None

    filtered = client.get("/api/reports?category=keys")
    assert filtered.status_code == 200
    assert filtered.json()["data"]["total"] == 1
    assert filtered.json()["data"]["items"][0]["category"] == "keys"


def test_get_patch_delete_enforce_owner_or_admin_only(
    client: TestClient,
) -> None:
    owner_claims = {"uid": "owner_1", "email": "owner@findback.ai"}
    other_claims = {"uid": "stranger_2", "email": "stranger@findback.ai"}
    admin_claims = {"uid": "admin_9", "email": "admin@findback.ai", "role": "admin"}

    with patch("app.core.security.verify_firebase_id_token", return_value=owner_claims):
        created = client.post(
            "/api/reports/found",
            headers={"Authorization": "Bearer tok"},
            json=_valid_payload("bags"),
        ).json()["data"]
    rid = created["id"]

    # Non-owner cannot see private clues, edit, or delete
    with patch("app.core.security.verify_firebase_id_token", return_value=other_claims):
        view_other = client.get(f"/api/reports/{rid}", headers={"Authorization": "Bearer tok"})
        assert view_other.status_code == 200
        assert view_other.json()["data"]["private_clues"] is None

        patch_other = client.patch(
            f"/api/reports/{rid}",
            headers={"Authorization": "Bearer tok"},
            json={"title": "Hijacked Title"},
        )
        assert patch_other.status_code == 403

        del_other = client.delete(f"/api/reports/{rid}", headers={"Authorization": "Bearer tok"})
        assert del_other.status_code == 403

    # Owner can view secrets and update
    with patch("app.core.security.verify_firebase_id_token", return_value=owner_claims):
        view_owner = client.get(f"/api/reports/{rid}", headers={"Authorization": "Bearer tok"})
        assert len(view_owner.json()["data"]["private_clues"]) == 1

        patch_owner = client.patch(
            f"/api/reports/{rid}",
            headers={"Authorization": "Bearer tok"},
            json={"title": "Updated Canvas Backpack"},
        )
        assert patch_owner.status_code == 200
        assert patch_owner.json()["data"]["title"] == "Updated Canvas Backpack"

    # Admin can delete
    with patch("app.core.security.verify_firebase_id_token", return_value=admin_claims):
        del_admin = client.delete(f"/api/reports/{rid}", headers={"Authorization": "Bearer tok"})
        assert del_admin.status_code == 200

    missing = client.get(f"/api/reports/{rid}")
    assert missing.status_code == 404


def test_validation_rejects_bad_images_and_missing_private_clues(client: TestClient) -> None:
    owner_claims = {"uid": "owner_1", "email": "owner@findback.ai"}
    bad_payload = _valid_payload()
    bad_payload["image_urls"] = ["http://insecure.example.com/photo.jpg"]
    with patch("app.core.security.verify_firebase_id_token", return_value=owner_claims):
        res = client.post(
            "/api/reports/lost",
            headers={"Authorization": "Bearer tok"},
            json=bad_payload,
        )
    assert res.status_code == 422

    no_clues = _valid_payload()
    no_clues["private_clues"] = []
    with patch("app.core.security.verify_firebase_id_token", return_value=owner_claims):
        res2 = client.post(
            "/api/reports/lost",
            headers={"Authorization": "Bearer tok"},
            json=no_clues,
        )
    assert res2.status_code == 422


def test_public_stats_endpoint_and_mine_requires_auth(client: TestClient) -> None:
    unauth_mine = client.get("/api/reports?mine=true")
    assert unauth_mine.status_code == 401

    owner_claims = {"uid": "stats_owner", "email": "stats@findback.ai"}
    with patch("app.core.security.verify_firebase_id_token", return_value=owner_claims):
        client.post(
            "/api/reports/lost",
            headers={"Authorization": "Bearer tok"},
            json=_valid_payload("electronics"),
        )
        client.post(
            "/api/reports/found",
            headers={"Authorization": "Bearer tok"},
            json=_valid_payload("wallets"),
        )

    stats = client.get("/api/reports/stats")
    assert stats.status_code == 200
    data = stats.json()["data"]
    assert data["active_lost_count"] == 1
    assert data["active_found_count"] == 1
    assert data["verified_recoveries_count"] == 0
