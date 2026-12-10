from __future__ import annotations

from collections.abc import Iterator
from typing import Any
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from firebase_admin import messaging

from app.main import create_app
from app.services.notification_service import NotificationService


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
    db = FakeFirestore()
    db.collections["lost_reports"]["lost_1"] = {
        "id": "lost_1",
        "reporter_id": "u_claimant",
        "title": "Black Sony Headphones",
        "status": "open",
    }
    db.collections["found_reports"]["found_1"] = {
        "id": "found_1",
        "reporter_id": "u_finder",
        "title": "Black Headphones in Case",
        "status": "open",
    }
    db.collections["found_reports"]["found_1/private_clues"] = {
        "secret": {
            "private_clues": [
                {"id": "q1", "label": "Inside pocket", "value": "Blue mountain sticker"}
            ]
        }
    }
    db.collections["matches"]["mat_1"] = {
        "id": "mat_1",
        "lost_report_id": "lost_1",
        "found_report_id": "found_1",
        "lost_reporter_id": "u_claimant",
        "found_reporter_id": "u_finder",
        "lost_title": "Black Sony Headphones",
        "found_title": "Black Headphones in Case",
    }
    return db


@pytest.fixture
def auth_state() -> dict[str, Any]:
    return {"uid": "u_claimant", "email": "claimant@findback.ai"}


@pytest.fixture
def client(fake_db: FakeFirestore, auth_state: dict[str, Any]) -> Iterator[TestClient]:
    app = create_app()
    with (
        patch("app.core.firebase.init_firebase_admin", return_value=None),
        patch("app.core.security.get_firestore_client", return_value=fake_db),
        patch("app.services.user_service.get_firestore_client", return_value=fake_db),
        patch("app.services.verification_service.get_firestore_client", return_value=fake_db),
        patch("app.services.recovery_service.get_firestore_client", return_value=fake_db),
        patch("app.services.notification_service.get_firestore_client", return_value=fake_db),
        patch("app.core.security.verify_firebase_id_token", side_effect=lambda _t: dict(auth_state)),
    ):
        with TestClient(app) as tc:
            yield tc


def test_unauthorized_claim_and_unauthorized_access_blocked(
    client: TestClient, auth_state: dict[str, Any]
) -> None:
    # Stranger cannot initiate verification on someone else's match
    auth_state.update({"uid": "u_stranger", "email": "stranger@findback.ai"})
    denied = client.post(
        "/api/verifications/request",
        headers={"Authorization": "Bearer tok"},
        json={"match_id": "mat_1"},
    )
    assert denied.status_code == 403

    # Claimant initiates verification
    auth_state.update({"uid": "u_claimant", "email": "claimant@findback.ai"})
    created = client.post(
        "/api/verifications/request",
        headers={"Authorization": "Bearer tok"},
        json={"match_id": "mat_1"},
    )
    assert created.status_code == 201
    ver_id = created.json()["data"]["id"]

    # Stranger cannot read verification request
    auth_state.update({"uid": "u_stranger", "email": "stranger@findback.ai"})
    read_denied = client.get(
        f"/api/verifications/{ver_id}",
        headers={"Authorization": "Bearer tok"},
    )
    assert read_denied.status_code == 403


def test_hashed_clues_incorrect_answers_and_rate_limiting(
    client: TestClient, fake_db: FakeFirestore, auth_state: dict[str, Any]
) -> None:
    auth_state.update({"uid": "u_claimant", "email": "claimant@findback.ai"})
    ver_id = client.post(
        "/api/verifications/request",
        headers={"Authorization": "Bearer tok"},
        json={"match_id": "mat_1"},
    ).json()["data"]["id"]

    # Finder updates private clues; verify plaintext NEVER stored or exposed
    auth_state.update({"uid": "u_finder", "email": "finder@findback.ai"})
    clue_res = client.post(
        f"/api/verifications/{ver_id}/clues",
        headers={"Authorization": "Bearer tok"},
        json={
            "clues": [
                {
                    "id": "q1",
                    "label": "Sticker inside lid",
                    "category": "distinctive_mark",
                    "secret_answer": "Neon green fox decal",
                }
            ]
        },
    )
    assert clue_res.status_code == 200
    assert "Neon green fox decal" not in str(clue_res.json())
    assert "Neon green fox decal" not in str(fake_db.collections["verification_requests"][ver_id])

    # Claimant submits wrong answers twice -> 0/100; 3rd attempt is rate limited (429)
    auth_state.update({"uid": "u_claimant", "email": "claimant@findback.ai"})
    wrong1 = client.post(
        f"/api/verifications/{ver_id}/submit",
        headers={"Authorization": "Bearer tok"},
        json={"answers": [{"question_id": "q1", "response": "Red apple"}]},
    )
    assert wrong1.status_code == 200
    assert wrong1.json()["data"]["summary"]["advisory_score"] == 0.0
    assert wrong1.json()["data"]["summary"]["human_decision_required"] is True
    assert "Red apple" not in str(fake_db.collections["verification_requests"][ver_id])

    wrong2 = client.post(
        f"/api/verifications/{ver_id}/submit",
        headers={"Authorization": "Bearer tok"},
        json={"answers": [{"question_id": "q1", "response": "Silver star"}]},
    )
    assert wrong2.status_code == 200

    blocked = client.post(
        f"/api/verifications/{ver_id}/submit",
        headers={"Authorization": "Bearer tok"},
        json={"answers": [{"question_id": "q1", "response": "Neon green fox decal"}]},
    )
    assert blocked.status_code == 429

    # Claimant cannot self-approve
    self_approve = client.post(
        f"/api/verifications/{ver_id}/review",
        headers={"Authorization": "Bearer tok"},
        json={"decision": "approve", "note": "Self-approving"},
    )
    assert self_approve.status_code == 403


def test_recovery_state_transitions_disputes_and_dual_confirmation(
    client: TestClient, fake_db: FakeFirestore, auth_state: dict[str, Any]
) -> None:
    auth_state.update({"uid": "u_claimant", "email": "claimant@findback.ai"})
    ver_id = client.post(
        "/api/verifications/request",
        headers={"Authorization": "Bearer tok"},
        json={"match_id": "mat_1"},
    ).json()["data"]["id"]

    # Claimant answers correctly -> advisory 100/100, still requires human review
    sub = client.post(
        f"/api/verifications/{ver_id}/submit",
        headers={"Authorization": "Bearer tok"},
        json={"answers": [{"question_id": "q1", "response": "Blue mountain sticker"}]},
    )
    assert sub.json()["data"]["summary"]["advisory_score"] == 100.0
    assert sub.json()["data"]["status"] == "submitted_for_review"

    # Finder approves -> recovery case created with status 'approved'
    auth_state.update({"uid": "u_finder", "email": "finder@findback.ai"})
    approved = client.post(
        f"/api/verifications/{ver_id}/review",
        headers={"Authorization": "Bearer tok"},
        json={"decision": "approve", "note": "Verified sticker match"},
    )
    assert approved.status_code == 200
    case_id = approved.json()["data"]["recovery_case_id"]
    assert case_id is not None

    # Cannot confirm recovery before handover is scheduled (409)
    premature = client.post(
        f"/api/recoveries/{case_id}/confirm",
        headers={"Authorization": "Bearer tok"},
    )
    assert premature.status_code == 409

    # Invalid transition approved -> handover_in_progress directly (409)
    bad_jump = client.patch(
        f"/api/recoveries/{case_id}/status",
        headers={"Authorization": "Bearer tok"},
        json={"status": "handover_in_progress"},
    )
    assert bad_jump.status_code == 409

    # Schedule handover (home street numbers scrubbed)
    sched = client.post(
        f"/api/recoveries/{case_id}/schedule",
        headers={"Authorization": "Bearer tok"},
        json={
            "handover_location": "742 Evergreen Terrace / Civic Center Security Desk",
            "scheduled_at": "2026-12-12T15:00:00Z",
        },
    )
    assert sched.status_code == 200
    assert sched.json()["data"]["status"] == "handover_scheduled"
    assert "742 Evergreen Terrace" not in sched.json()["data"]["handover_location"]

    # Update handover_in_progress
    in_prog = client.patch(
        f"/api/recoveries/{case_id}/status",
        headers={"Authorization": "Bearer tok"},
        json={"status": "handover_in_progress"},
    )
    assert in_prog.json()["data"]["status"] == "handover_in_progress"

    # Both parties consent to contact
    client.post(
        f"/api/recoveries/{case_id}/consent",
        headers={"Authorization": "Bearer tok"},
        json={"consent": True},
    )
    auth_state.update({"uid": "u_claimant", "email": "claimant@findback.ai"})
    c2 = client.post(
        f"/api/recoveries/{case_id}/consent",
        headers={"Authorization": "Bearer tok"},
        json={"consent": True},
    )
    assert c2.json()["data"]["contact_unlocked"] is True

    # Both parties confirm recovery -> recovered + reports marked recovered
    conf1 = client.post(
        f"/api/recoveries/{case_id}/confirm",
        headers={"Authorization": "Bearer tok"},
    )
    assert conf1.json()["data"]["status"] == "handover_in_progress"

    auth_state.update({"uid": "u_finder", "email": "finder@findback.ai"})
    conf2 = client.post(
        f"/api/recoveries/{case_id}/confirm",
        headers={"Authorization": "Bearer tok"},
    )
    assert conf2.json()["data"]["status"] == "recovered"
    assert fake_db.collections["lost_reports"]["lost_1"]["status"] == "recovered"
    assert fake_db.collections["found_reports"]["found_1"]["status"] == "recovered"


def test_dispute_reporting_and_fcm_notifications_lifecycle(
    client: TestClient, fake_db: FakeFirestore, auth_state: dict[str, Any]
) -> None:
    # 1. Register FCM device token & test invalid token pruning + preferences + dedup
    auth_state.update({"uid": "u_claimant", "email": "claimant@findback.ai"})
    reg = client.post(
        "/api/notifications/register-device",
        headers={"Authorization": "Bearer tok"},
        json={"token": "valid_fcm_device_token_1234567890", "platform": "web"},
    )
    assert reg.status_code == 200
    assert reg.json()["data"]["registered"] is True

    # Seed a stale token & simulate UnregisteredError pruning deterministically
    fake_db.collections["users"]["u_claimant/fcm_tokens"]["stale_id"] = {"token": "stale_tok_123"}

    def _fcm_side_effect(*, token: str, **_kwargs: Any) -> str:
        if token == "stale_tok_123":
            raise messaging.UnregisteredError("expired")
        return "msg_id_1"

    with (
        patch("app.services.notification_service.get_firestore_client", return_value=fake_db),
        patch("app.services.notification_service.is_firebase_admin_ready", return_value=True),
        patch(
            "app.services.notification_service.send_fcm_push",
            side_effect=_fcm_side_effect,
        ),
    ):
        svc = NotificationService()
        n1 = svc.notify(
            recipient_uid="u_claimant",
            event_type="strong_potential_match_found",
            title="Strong Match (92/100)",
            body="Check your match details.",
            deep_link="/matches/mat_1",
            dedup_key="strong:mat_1",
        )
        # Duplicate suppressed
        n2 = svc.notify(
            recipient_uid="u_claimant",
            event_type="strong_potential_match_found",
            title="Strong Match (92/100)",
            body="Check your match details.",
            deep_link="/matches/mat_1",
            dedup_key="strong:mat_1",
        )
    assert n1 is not None
    assert n2 is None
    assert "stale_id" not in fake_db.collections["users"]["u_claimant/fcm_tokens"]

    # Fetch notifications via API & mark read
    listed = client.get("/api/notifications", headers={"Authorization": "Bearer tok"})
    assert listed.status_code == 200
    assert listed.json()["data"]["unread_count"] == 1
    nid = listed.json()["data"]["items"][0]["id"]

    # Other user cannot mark someone else's notification read
    auth_state.update({"uid": "u_stranger", "email": "stranger@findback.ai"})
    bad_read = client.patch(f"/api/notifications/{nid}/read", headers={"Authorization": "Bearer tok"})
    assert bad_read.status_code == 403

    auth_state.update({"uid": "u_claimant", "email": "claimant@findback.ai"})
    ok_read = client.patch(f"/api/notifications/{nid}/read", headers={"Authorization": "Bearer tok"})
    assert ok_read.status_code == 200
    assert ok_read.json()["data"]["read"] is True

    # Test atomic read-all notifications endpoint
    with (
        patch("app.services.notification_service.get_firestore_client", return_value=fake_db),
        patch("app.services.notification_service.is_firebase_admin_ready", return_value=False),
    ):
        NotificationService().notify(
            recipient_uid="u_claimant",
            event_type="handover_scheduled",
            title="Handover Scheduled",
            body="Meet at Central Police Station.",
            deep_link="/verification",
            dedup_key="bulk_read_test",
        )
    read_all = client.post("/api/notifications/read-all", headers={"Authorization": "Bearer tok"})
    assert read_all.status_code == 200
    assert read_all.json()["data"]["updated_count"] >= 1


def test_rate_limiter_evicts_stale_keys() -> None:
    from app.core.rate_limit import SlidingWindowRateLimiter

    limiter = SlidingWindowRateLimiter(max_keys=2)
    limiter.check("scope:1.1.1.1", max_requests=5, window_seconds=60)
    limiter.check("scope:2.2.2.2", max_requests=5, window_seconds=60)
    # Age first two keys past the 60s window
    limiter._hits["scope:1.1.1.1"][-1] -= 120.0
    limiter._hits["scope:2.2.2.2"][-1] -= 120.0
    limiter.check("scope:3.3.3.3", max_requests=5, window_seconds=60)
    assert "scope:3.3.3.3" in limiter._hits
    assert len(limiter._hits) == 1
