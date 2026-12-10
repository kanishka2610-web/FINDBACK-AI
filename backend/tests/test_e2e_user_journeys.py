from __future__ import annotations

from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.core.rate_limit import get_rate_limiter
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
            if "/" not in k and isinstance(v, dict)
        ]


class FakeFirestore:
    def __init__(self) -> None:
        self.collections: dict[str, dict[str, Any]] = {
            "users": {},
            "lost_reports": {},
            "found_reports": {},
            "matches": {},
            "verification_requests": {},
            "recovery_cases": {},
            "notifications": {},
            "disputes": {},
            "audit_logs": {},
        }

    def collection(self, name: str) -> FakeCollectionRef:
        if name not in self.collections:
            self.collections[name] = {}
        return FakeCollectionRef(self.collections[name])


@pytest.fixture
def fake_db() -> FakeFirestore:
    return FakeFirestore()


def test_all_five_end_to_end_user_journeys(fake_db: FakeFirestore) -> None:
    get_rate_limiter().reset()
    app = create_app()
    active_claims: dict[str, Any] = {
        "uid": "user_lost_1",
        "email": "lostuser@findback.ai",
        "name": "Alex Rivera",
    }

    with (
        patch("app.core.firebase.init_firebase_admin", return_value=None),
        patch("app.core.security.get_firestore_client", return_value=fake_db),
        patch("app.services.user_service.get_firestore_client", return_value=fake_db),
        patch("app.services.report_service.get_firestore_client", return_value=fake_db),
        patch("app.services.matching_service.get_firestore_client", return_value=fake_db),
        patch("app.services.verification_service.get_firestore_client", return_value=fake_db),
        patch("app.services.recovery_service.get_firestore_client", return_value=fake_db),
        patch("app.services.notification_service.get_firestore_client", return_value=fake_db),
        patch("app.services.ai_pipeline.get_firestore_client", return_value=fake_db),
        patch("app.core.security.verify_firebase_id_token", side_effect=lambda _t: dict(active_claims)),
    ):
        with TestClient(app) as tc:
            # --- JOURNEY 1: Register User 1, login, report lost item, view in dashboard ---
            reg1 = tc.post(
                "/api/v1/auth/session",
                headers={"Authorization": "Bearer tok1"},
                json={"full_name": "Alex Rivera"},
            )
            assert reg1.status_code == 200
            assert reg1.json()["data"]["role"] == "user"

            lost_res = tc.post(
                "/api/reports/lost",
                headers={"Authorization": "Bearer tok1"},
                json={
                    "title": "Black Sony WH-1000XM5 Headphones",
                    "category": "electronics",
                    "public_description": "Matte black over-ear wireless headphones in gray fabric case.",
                    "identifying_marks": "Fine silver scratch near left hinge",
                    "event_timestamp": "2026-12-09T14:00:00Z",
                    "location": {
                        "lat": 37.7749,
                        "lng": -122.4194,
                        "address_label": "Civic Center Main Library",
                    },
                    "image_urls": ["https://firebasestorage.googleapis.com/v0/b/app/o/lost.jpg"],
                    "private_clues": [
                        {"id": "c1", "label": "Case pocket", "value": "Gold airplane jack adapter"}
                    ],
                },
            )
            assert lost_res.status_code == 201
            lost_id = lost_res.json()["data"]["id"]

            mine_res = tc.get("/api/reports?mine=true", headers={"Authorization": "Bearer tok1"})
            assert mine_res.status_code == 200
            assert any(r["id"] == lost_id for r in mine_res.json()["data"]["items"])

            # --- JOURNEY 2: Register User 2, report found item, trigger AI analysis ---
            active_claims = {
                "uid": "user_found_2",
                "email": "finder@findback.ai",
                "name": "Samir Patel",
            }
            reg2 = tc.post(
                "/api/v1/auth/session",
                headers={"Authorization": "Bearer tok2"},
                json={"full_name": "Samir Patel"},
            )
            assert reg2.status_code == 200

            found_res = tc.post(
                "/api/reports/found",
                headers={"Authorization": "Bearer tok2"},
                json={
                    "title": "Black Over-Ear Sony Headphones in Gray Case",
                    "category": "electronics",
                    "public_description": "Black Sony WH-1000XM5 wireless headphones in gray fabric case.",
                    "identifying_marks": "Silver scratch near left hinge",
                    "event_timestamp": "2026-12-09T15:30:00Z",
                    "location": {
                        "lat": 37.7751,
                        "lng": -122.4191,
                        "address_label": "Civic Center Plaza",
                    },
                    "image_urls": ["https://firebasestorage.googleapis.com/v0/b/app/o/found.jpg"],
                    "private_clues": [
                        {"id": "c1", "label": "Inside pocket", "value": "Gold airplane jack adapter"}
                    ],
                },
            )
            assert found_res.status_code == 201
            found_id = found_res.json()["data"]["id"]

            ai_res = tc.post(
                f"/api/ai/enrich-report/{found_id}",
                headers={"Authorization": "Bearer tok2"},
            )
            assert ai_res.status_code == 200
            assert ai_res.json()["data"]["report_id"] == found_id

            # --- JOURNEY 3: Run matching, save match, notify both parties ---
            match_run = tc.post(
                f"/api/matches/run/{found_id}",
                headers={"Authorization": "Bearer tok2"},
            )
            assert match_run.status_code == 200
            matches = match_run.json()["data"]["matches"]
            assert len(matches) >= 1
            match_id = matches[0]["id"]
            assert matches[0]["final_score"] >= 50.0
            assert len(matches[0]["match_reasons"]) >= 1

            notif_finder = tc.get("/api/notifications", headers={"Authorization": "Bearer tok2"})
            assert notif_finder.status_code == 200
            assert notif_finder.json()["data"]["unread_count"] >= 1

            active_claims = {"uid": "user_lost_1", "email": "lostuser@findback.ai"}
            notif_claimant = tc.get("/api/notifications", headers={"Authorization": "Bearer tok1"})
            assert notif_claimant.status_code == 200
            assert notif_claimant.json()["data"]["unread_count"] >= 1

            # --- JOURNEY 4: Finder clues -> Claimant answers -> Finder reviews & approves ---
            ver_req = tc.post(
                "/api/verifications/request",
                headers={"Authorization": "Bearer tok1"},
                json={"match_id": match_id},
            )
            assert ver_req.status_code == 201
            ver_id = ver_req.json()["data"]["id"]

            active_claims = {"uid": "user_found_2", "email": "finder@findback.ai"}
            clues_res = tc.post(
                f"/api/verifications/{ver_id}/clues",
                headers={"Authorization": "Bearer tok2"},
                json={
                    "clues": [
                        {
                            "id": "q1",
                            "label": "Inside pocket item",
                            "category": "contents",
                            "secret_answer": "Gold airplane jack adapter",
                        }
                    ]
                },
            )
            assert clues_res.status_code == 200

            active_claims = {"uid": "user_lost_1", "email": "lostuser@findback.ai"}
            ans_res = tc.post(
                f"/api/verifications/{ver_id}/submit",
                headers={"Authorization": "Bearer tok1"},
                json={"answers": [{"question_id": "q1", "response": "Gold airplane jack adapter"}]},
            )
            assert ans_res.status_code == 200
            assert ans_res.json()["data"]["summary"]["advisory_score"] == 100.0

            active_claims = {"uid": "user_found_2", "email": "finder@findback.ai"}
            review_res = tc.post(
                f"/api/verifications/{ver_id}/review",
                headers={"Authorization": "Bearer tok2"},
                json={"decision": "approve", "note": "Matches exact hidden accessory."},
            )
            assert review_res.status_code == 200
            case_id = review_res.json()["data"]["recovery_case_id"]
            assert case_id is not None

            # --- JOURNEY 5: Open recovery case -> schedule handover -> confirm recovery -> closed ---
            sched_res = tc.post(
                f"/api/recoveries/{case_id}/schedule",
                headers={"Authorization": "Bearer tok2"},
                json={
                    "handover_location": "Civic Center Transit Security Desk",
                    "scheduled_at": "2026-12-11T16:00:00Z",
                },
            )
            assert sched_res.status_code == 200
            assert sched_res.json()["data"]["status"] == "handover_scheduled"

            # Finder confirms, then Claimant confirms -> recovered
            tc.post(f"/api/recoveries/{case_id}/confirm", headers={"Authorization": "Bearer tok2"})
            active_claims = {"uid": "user_lost_1", "email": "lostuser@findback.ai"}
            final_rec = tc.post(
                f"/api/recoveries/{case_id}/confirm",
                headers={"Authorization": "Bearer tok1"},
            )
            assert final_rec.status_code == 200
            assert final_rec.json()["data"]["status"] == "recovered"
            assert fake_db.collections["lost_reports"][lost_id]["status"] == "recovered"
            assert fake_db.collections["found_reports"][found_id]["status"] == "recovered"
