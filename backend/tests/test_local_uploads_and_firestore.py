from __future__ import annotations

import io
from collections.abc import Iterator
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.core.config import get_settings
from app.main import create_app
from app.services.gemini_service import fetch_image_bytes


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
        raw = self._store.get(self._doc_id)
        return FakeDocSnapshot(self._doc_id, raw if isinstance(raw, dict) else None)

    def set(self, data: dict[str, Any], merge: bool = False) -> None:
        existing = self._store.get(self._doc_id)
        if merge and isinstance(existing, dict):
            self._store[self._doc_id] = {**existing, **data}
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
        return [
            FakeDocSnapshot(k, v)
            for k, v in self._store.items()
            if isinstance(v, dict) and "/" not in k
        ]


class FakeFirestoreClient:
    def __init__(self) -> None:
        self.collections: dict[str, dict[str, Any]] = {
            "users": {},
            "lost_reports": {},
            "found_reports": {},
            "matches": {},
            "uploaded_images": {},
            "audit_logs": {},
        }

    def collection(self, name: str) -> FakeCollectionRef:
        if name not in self.collections:
            self.collections[name] = {}
        return FakeCollectionRef(self.collections[name])


def _make_png_bytes(color: tuple[int, int, int] = (37, 99, 235)) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (32, 32), color=color)
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def fake_db() -> FakeFirestoreClient:
    return FakeFirestoreClient()


@pytest.fixture
def upload_client(
    fake_db: FakeFirestoreClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[TestClient]:
    monkeypatch.setenv("LOCAL_UPLOAD_DIR", str(tmp_path / "uploads"))
    monkeypatch.setenv("MAX_UPLOAD_IMAGE_MB", "1")
    monkeypatch.setenv("ENABLE_FIREBASE_STORAGE", "false")
    get_settings.cache_clear()

    app = create_app()
    with (
        patch("app.core.firebase.init_firebase_admin", return_value=None),
        patch("app.core.security.get_firestore_client", return_value=fake_db),
        patch("app.services.user_service.get_firestore_client", return_value=fake_db),
        patch("app.services.upload_service.get_firestore_client", return_value=fake_db),
        patch("app.services.report_service.get_firestore_client", return_value=fake_db),
        patch("app.services.matching_service.get_firestore_client", return_value=fake_db),
        patch("app.services.ai_pipeline.get_firestore_client", return_value=fake_db),
    ):
        with TestClient(app) as test_client:
            yield test_client

    get_settings.cache_clear()


def test_local_upload_requires_authentication(upload_client: TestClient) -> None:
    png_bytes = _make_png_bytes()
    res = upload_client.post(
        "/api/v1/uploads/images",
        files={"file": ("item.png", png_bytes, "image/png")},
        data={"report_type": "lost"},
    )
    assert res.status_code == 401
    assert res.json()["detail"]["code"] == "UNAUTHORIZED"


def test_local_upload_stores_image_metadata_and_serves_image_without_firebase_storage(
    upload_client: TestClient, fake_db: FakeFirestoreClient
) -> None:
    png_bytes = _make_png_bytes()
    decoded = {"uid": "uid_owner", "email": "owner@findback.ai", "name": "Owner User"}

    with patch("app.core.security.verify_firebase_id_token", return_value=decoded):
        res = upload_client.post(
            "/api/v1/uploads/images",
            headers={"Authorization": "Bearer valid-jwt"},
            files={"file": ("backpack.png", png_bytes, "image/png")},
            data={"report_type": "lost"},
        )

    assert res.status_code == 201
    data = res.json()["data"]
    assert data["storage_backend"] == "local"
    assert data["content_type"] == "image/png"
    assert data["width"] == 32
    assert data["height"] == 32
    assert data["url"].startswith("http://testserver/api/v1/uploads/items/")
    assert data["id"] in fake_db.collections["uploaded_images"]

    # Image is retrievable via the returned URL
    img_res = upload_client.get(f"/api/v1/uploads/items/{data['filename']}")
    assert img_res.status_code == 200
    assert img_res.content == png_bytes


def test_local_upload_rejects_invalid_type_spoofed_bytes_and_oversized_files(
    upload_client: TestClient,
) -> None:
    decoded = {"uid": "uid_owner", "email": "owner@findback.ai"}
    with patch("app.core.security.verify_firebase_id_token", return_value=decoded):
        bad_mime = upload_client.post(
            "/api/v1/uploads/images",
            headers={"Authorization": "Bearer valid-jwt"},
            files={"file": ("notes.txt", b"hello world", "text/plain")},
        )
        assert bad_mime.status_code == 400
        assert bad_mime.json()["detail"]["code"] == "UNSUPPORTED_MEDIA_TYPE"

        spoofed = upload_client.post(
            "/api/v1/uploads/images",
            headers={"Authorization": "Bearer valid-jwt"},
            files={"file": ("fake.png", b"not-actually-an-image", "image/png")},
        )
        assert spoofed.status_code == 400
        assert spoofed.json()["detail"]["code"] == "INVALID_IMAGE_FILE"

        oversized = upload_client.post(
            "/api/v1/uploads/images",
            headers={"Authorization": "Bearer valid-jwt"},
            files={"file": ("huge.png", b"\x89PNG" + b"0" * (2 * 1024 * 1024), "image/png")},
        )
        assert oversized.status_code == 400
        assert oversized.json()["detail"]["code"] == "FILE_TOO_LARGE"


def test_local_upload_blocks_invalid_filename_lookup(upload_client: TestClient) -> None:
    bad_name = upload_client.get("/api/v1/uploads/items/not_a_hex_hash.png")
    assert bad_name.status_code == 400


@pytest.mark.anyio
async def test_lost_and_found_reports_and_ai_fetch_accept_local_upload_urls(
    upload_client: TestClient, fake_db: FakeFirestoreClient
) -> None:
    png_bytes = _make_png_bytes((220, 38, 38))
    lost_user = {"uid": "uid_lost", "email": "lost@findback.ai", "name": "Lost Reporter"}
    found_user = {"uid": "uid_found", "email": "found@findback.ai", "name": "Found Reporter"}

    with patch("app.core.security.verify_firebase_id_token", return_value=lost_user):
        up_res = upload_client.post(
            "/api/v1/uploads/images",
            headers={"Authorization": "Bearer jwt-lost"},
            files={"file": ("wallet.png", png_bytes, "image/png")},
            data={"report_type": "lost"},
        )
        assert up_res.status_code == 201
        image_url = up_res.json()["data"]["url"]

        lost_res = upload_client.post(
            "/api/reports/lost",
            headers={"Authorization": "Bearer jwt-lost"},
            json={
                "title": "Crimson Leather Wallet",
                "category": "wallets",
                "public_description": "Lost slim crimson wallet near Central Metro gate.",
                "identifying_marks": "Gold zipper pull on side pocket",
                "event_timestamp": "2026-12-10T09:00:00Z",
                "location": {
                    "lat": 19.076,
                    "lng": 72.8777,
                    "address_label": "Mumbai Central Metro Station",
                },
                "image_urls": [image_url],
                "private_clues": [
                    {"id": "c1", "label": "Card inside", "value": "Metro card ending 4421"}
                ],
            },
        )

    assert lost_res.status_code == 201
    lost_id = lost_res.json()["data"]["id"]
    assert lost_id in fake_db.collections["lost_reports"]

    # AI fetch reads the locally uploaded image without Firebase Storage
    fetched_bytes, fetched_mime = await fetch_image_bytes(image_url)
    assert fetched_bytes == png_bytes
    assert fetched_mime == "image/png"

    with patch("app.core.security.verify_firebase_id_token", return_value=found_user):
        # Attempting to attach another user's uploaded image is blocked
        hijack_res = upload_client.post(
            "/api/reports/found",
            headers={"Authorization": "Bearer jwt-found"},
            json={
                "title": "Red Wallet Found",
                "category": "wallets",
                "public_description": "Found red leather wallet beside ticket counter.",
                "identifying_marks": "Brass zipper pull",
                "event_timestamp": "2026-12-10T10:30:00Z",
                "location": {
                    "lat": 19.0762,
                    "lng": 72.8779,
                    "address_label": "Mumbai Central Concourse",
                },
                "image_urls": [image_url],
                "private_clues": [
                    {"id": "c1", "label": "Card inside", "value": "Metro card ending 4421"}
                ],
            },
        )
        assert hijack_res.status_code == 403
        assert hijack_res.json()["detail"]["code"] == "IMAGE_OWNERSHIP_REQUIRED"

        # Inline base64 images are rejected from Firestore report payloads
        b64_res = upload_client.post(
            "/api/reports/found",
            headers={"Authorization": "Bearer jwt-found"},
            json={
                "title": "Red Wallet Found",
                "category": "wallets",
                "public_description": "Found red leather wallet beside ticket counter.",
                "identifying_marks": "Brass zipper pull",
                "event_timestamp": "2026-12-10T10:30:00Z",
                "location": {
                    "lat": 19.0762,
                    "lng": 72.8779,
                    "address_label": "Mumbai Central Concourse",
                },
                "image_urls": ["data:image/png;base64,iVBORw0KGgo="],
                "private_clues": [
                    {"id": "c1", "label": "Card inside", "value": "Metro card ending 4421"}
                ],
            },
        )
        assert b64_res.status_code == 422

        # Upload found user's own photo and create found report
        up_found = upload_client.post(
            "/api/v1/uploads/images",
            headers={"Authorization": "Bearer jwt-found"},
            files={"file": ("found_wallet.png", png_bytes, "image/png")},
            data={"report_type": "found"},
        )
        assert up_found.status_code == 201
        found_image_url = up_found.json()["data"]["url"]

        found_res = upload_client.post(
            "/api/reports/found",
            headers={"Authorization": "Bearer jwt-found"},
            json={
                "title": "Red Wallet Found",
                "category": "wallets",
                "public_description": "Found red leather wallet beside ticket counter.",
                "identifying_marks": "Brass zipper pull",
                "event_timestamp": "2026-12-10T10:30:00Z",
                "location": {
                    "lat": 19.0762,
                    "lng": 72.8779,
                    "address_label": "Mumbai Central Concourse",
                },
                "image_urls": [found_image_url],
                "private_clues": [
                    {"id": "c1", "label": "Card inside", "value": "Metro card ending 4421"}
                ],
            },
        )

    assert found_res.status_code == 201
    found_id = found_res.json()["data"]["id"]
    assert found_id in fake_db.collections["found_reports"]

    # Guests can browse & view public read-only reports without logging in
    guest_list = upload_client.get("/api/reports")
    assert guest_list.status_code == 200
    assert guest_list.json()["data"]["total"] >= 2
    guest_detail = upload_client.get(f"/api/reports/{found_id}")
    assert guest_detail.status_code == 200
    assert guest_detail.json()["data"]["private_clues"] is None


def test_upload_endpoint_enforces_rate_limiting(upload_client: TestClient) -> None:
    png_bytes = _make_png_bytes()
    decoded = {"uid": "uid_rl", "email": "rl@findback.ai"}
    statuses: list[int] = []
    with patch("app.core.security.verify_firebase_id_token", return_value=decoded):
        for _ in range(21):
            res = upload_client.post(
                "/api/v1/uploads/images",
                headers={"Authorization": "Bearer valid-jwt"},
                files={"file": ("item.png", png_bytes, "image/png")},
                data={"report_type": "lost"},
            )
            statuses.append(res.status_code)

    assert statuses[:20] == [201] * 20
    assert statuses[20] == 429


def test_vercel_serverless_upload_blob_fallback_and_https_urls(
    upload_client: TestClient,
    fake_db: FakeFirestoreClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("VERCEL", "1")
    png_bytes = _make_png_bytes()
    decoded = {"uid": "uid_vercel", "email": "vercel@findback.ai"}
    with patch("app.core.security.verify_firebase_id_token", return_value=decoded):
        up_res = upload_client.post(
            "/api/v1/uploads/images",
            headers={
                "Authorization": "Bearer valid-jwt",
                "x-forwarded-proto": "https",
            },
            files={"file": ("camera.png", png_bytes, "image/png")},
            data={"report_type": "lost"},
        )
        assert up_res.status_code == 201
        uploaded = up_res.json()["data"]
        filename = uploaded["filename"]
        assert uploaded["url"].startswith("https://")
        assert filename in fake_db.collections.get("uploaded_image_blobs", {})

        # Simulate cold serverless container by deleting cached /tmp file
        from app.services.upload_service import get_items_upload_dir

        cached_file = get_items_upload_dir() / filename
        assert cached_file.exists()
        cached_file.unlink()

        served = upload_client.get(f"/api/v1/uploads/items/{filename}")
        assert served.status_code == 200
        assert served.content == png_bytes

        report_res = upload_client.post(
            "/api/reports/lost",
            headers={"Authorization": "Bearer valid-jwt"},
            json={
                "title": "Black Keychain Lost",
                "category": "keys",
                "public_description": "Dropped silver keys with leather tag near North Gate.",
                "identifying_marks": "Scratch on keyring",
                "event_timestamp": "2026-12-10T10:30:00Z",
                "location": {
                    "lat": 19.0762,
                    "lng": 72.8779,
                    "address_label": "North Gate Transit Plaza",
                },
                "image_urls": [uploaded["url"]],
                "private_clues": [
                    {"id": "c1", "label": "Key tag text", "value": "Unit 4B Blue Tag"}
                ],
            },
        )
        assert report_res.status_code == 201
