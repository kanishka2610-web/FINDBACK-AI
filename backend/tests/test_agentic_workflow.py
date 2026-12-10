from __future__ import annotations

from typing import Any
from unittest.mock import patch

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.agents.state_machine import WorkflowStage, WorkflowStatus, validate_transition
from app.agents.tools import NotificationTools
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
            "matches": {},
            "notifications": {},
            "verification_requests": {},
            "recovery_cases": {},
            "workflows": {},
            "audit_logs": {},
        }

    def collection(self, name: str) -> FakeCollectionRef:
        if name not in self.collections:
            self.collections[name] = {}
        return FakeCollectionRef(self.collections[name])


def test_state_machine_rejects_invalid_transitions() -> None:
    validate_transition(WorkflowStatus.IN_PROGRESS, WorkflowStatus.AWAITING_MATCH_DECISION)
    with pytest.raises(HTTPException):
        # Cannot jump directly from AWAITING_VERIFICATION_ANSWERS to CLOSED_RECOVERED without human approval
        validate_transition(WorkflowStatus.AWAITING_VERIFICATION_ANSWERS, WorkflowStatus.CLOSED_RECOVERED)


def test_notification_deduplication_prevents_duplicates() -> None:
    fake_db = FakeFirestore()
    with patch("app.agents.tools.get_firestore_client", return_value=fake_db):
        tools = NotificationTools()
        first = tools.send_deduplicated_notification(
            recipient_uid="u1",
            notif_type="match_found",
            title="Match",
            body="Found near library",
            related_path="/matches/m1",
            dedup_key="wf1:m1",
        )
        second = tools.send_deduplicated_notification(
            recipient_uid="u1",
            notif_type="match_found",
            title="Match",
            body="Found near library",
            related_path="/matches/m1",
            dedup_key="wf1:m1",
        )
    assert first is True
    assert second is False
    assert len(fake_db.collections["notifications"]) == 1


def test_full_6_stage_agentic_workflow_human_approval_and_dual_recovery() -> None:
    fake_db = FakeFirestore()
    fake_db.collections["lost_reports"]["lost_w1"] = {
        "id": "lost_w1",
        "type": "lost",
        "reporter_id": "u_claimant",
        "reporter_display_name": "Alex",
        "title": "Black Sony Headphones",
        "category": "electronics",
        "public_description": "Black Sony wireless headphones in gray case",
        "identifying_marks": "Left hinge scratch",
        "event_timestamp": "2026-12-09T14:00:00Z",
        "location": {"lat": 37.7749, "lng": -122.4194, "address_label": "Civic Center"},
        "image_urls": [],
        "status": "open",
        "has_private_clues": True,
        "created_at": "2026-12-09T14:10:00Z",
        "updated_at": "2026-12-09T14:10:00Z",
    }
    fake_db.collections["found_reports"]["found_w1"] = {
        "id": "found_w1",
        "type": "found",
        "reporter_id": "u_finder",
        "reporter_display_name": "Samir",
        "title": "Sony Headphones in Gray Case",
        "category": "electronics",
        "public_description": "Black Sony wireless headphones in gray case found near bench",
        "identifying_marks": "Left hinge scratch",
        "event_timestamp": "2026-12-09T15:00:00Z",
        "location": {"lat": 37.7750, "lng": -122.4193, "address_label": "Civic Center"},
        "image_urls": [],
        "status": "open",
        "has_private_clues": True,
        "created_at": "2026-12-09T15:10:00Z",
        "updated_at": "2026-12-09T15:10:00Z",
    }
    fake_db.collections["found_reports"]["found_w1/private_clues"] = {
        "secret": {
            "private_clues": [
                {"id": "c1", "label": "Case pocket", "value": "Gold airplane jack adapter"}
            ]
        }
    }

    app = create_app()
    active_claims: dict[str, Any] = {"uid": "u_claimant", "email": "alex@findback.ai"}

    with (
        patch("app.core.firebase.init_firebase_admin", return_value=None),
        patch("app.core.security.get_firestore_client", return_value=fake_db),
        patch("app.services.user_service.get_firestore_client", return_value=fake_db),
        patch("app.services.report_service.get_firestore_client", return_value=fake_db),
        patch("app.services.matching_service.get_firestore_client", return_value=fake_db),
        patch("app.services.workflow_service.get_firestore_client", return_value=fake_db),
        patch("app.agents.tools.get_firestore_client", return_value=fake_db),
        patch("app.services.ai_pipeline.get_firestore_client", return_value=fake_db),
        patch("app.core.security.verify_firebase_id_token", side_effect=lambda _t: dict(active_claims)),
    ):
        with TestClient(app) as tc:
            # Stage 1 -> 2 -> 3: Start workflow
            start_res = tc.post(
                "/api/workflows/start/lost_w1",
                headers={"Authorization": "Bearer tok"},
            )
            assert start_res.status_code == 200
            wf = start_res.json()["data"]
            wf_id = wf["id"]
            assert wf["current_stage"] == WorkflowStage.MATCH_NOTIFICATION.value
            assert wf["status"] == WorkflowStatus.AWAITING_MATCH_DECISION.value

            # Idempotent start returns same workflow
            repeat_start = tc.post(
                "/api/workflows/start/lost_w1",
                headers={"Authorization": "Bearer tok"},
            )
            assert repeat_start.json()["data"]["id"] == wf_id

            # Stage 3 -> 4: Claimant accepts match and receives non-leaking questions
            accept_res = tc.post(
                f"/api/workflows/{wf_id}/accept-match",
                headers={"Authorization": "Bearer tok"},
            )
            assert accept_res.status_code == 200
            accept_data = accept_res.json()["data"]
            assert accept_data["status"] == WorkflowStatus.AWAITING_VERIFICATION_ANSWERS.value
            assert "Gold airplane jack adapter" not in str(accept_data["verification_questions"])

            # Stage 4: Claimant submits answers -> AI gives advisory score ONLY, never auto-approves
            submit_res = tc.post(
                f"/api/workflows/{wf_id}/submit-verification",
                headers={"Authorization": "Bearer tok"},
                json={"answers": [{"question_id": "c1", "response": "Gold airplane jack adapter"}]},
            )
            assert submit_res.status_code == 200
            sub_data = submit_res.json()["data"]
            assert sub_data["status"] == WorkflowStatus.AWAITING_HUMAN_APPROVAL.value
            assert sub_data["human_approved"] is False
            assert sub_data["advisory_score"] == 100.0

            # Claimant CANNOT approve their own claim!
            claimant_approve = tc.post(
                f"/api/workflows/{wf_id}/approve",
                headers={"Authorization": "Bearer tok"},
            )
            assert claimant_approve.status_code == 403

            # Finder approves -> opens Stage 5 Recovery Coordination
            active_claims = {"uid": "u_finder", "email": "samir@findback.ai"}
            finder_approve = tc.post(
                f"/api/workflows/{wf_id}/approve",
                headers={"Authorization": "Bearer tok"},
                json={"note": "Confirmed exact adapter detail."},
            )
            assert finder_approve.status_code == 200
            rec_data = finder_approve.json()["data"]
            assert rec_data["human_approved"] is True
            assert rec_data["status"] == WorkflowStatus.RECOVERY_ACTIVE.value
            assert rec_data["recovery_case"]["contact_unlocked"] is False

            # Contact-consent requires BOTH parties
            tc.post(
                f"/api/workflows/{wf_id}/consent-contact",
                headers={"Authorization": "Bearer tok"},
                json={"consent": True},
            )
            active_claims = {"uid": "u_claimant", "email": "alex@findback.ai"}
            consent2 = tc.post(
                f"/api/workflows/{wf_id}/consent-contact",
                headers={"Authorization": "Bearer tok"},
                json={"consent": True},
            )
            assert consent2.json()["data"]["recovery_case"]["contact_unlocked"] is True

            # Propose public handover
            handover_res = tc.post(
                f"/api/workflows/{wf_id}/handover",
                headers={"Authorization": "Bearer tok"},
                json={
                    "safe_location": "Civic Center Transit Security Desk",
                    "scheduled_at": "2026-12-11T15:00:00Z",
                },
            )
            assert handover_res.status_code == 200
            assert handover_res.json()["data"]["recovery_case"]["handover_status"] == "scheduled"

            # First party confirms recovery -> still recovery_active until counterpart confirms!
            c1_res = tc.post(
                f"/api/workflows/{wf_id}/confirm-recovery",
                headers={"Authorization": "Bearer tok"},
            )
            assert c1_res.json()["data"]["status"] == WorkflowStatus.RECOVERY_ACTIVE.value

            # Second party confirms recovery -> Stage 6 CASE_CLOSURE & reports marked recovered!
            active_claims = {"uid": "u_finder", "email": "samir@findback.ai"}
            c2_res = tc.post(
                f"/api/workflows/{wf_id}/confirm-recovery",
                headers={"Authorization": "Bearer tok"},
            )
            closed = c2_res.json()["data"]
            assert closed["status"] == WorkflowStatus.CLOSED_RECOVERED.value
            assert closed["current_stage"] == WorkflowStage.CASE_CLOSURE.value
            assert fake_db.collections["lost_reports"]["lost_w1"]["status"] == "recovered"
            assert fake_db.collections["found_reports"]["found_w1"]["status"] == "recovered"
            assert len(fake_db.collections["audit_logs"]) >= 6


def test_workflow_reject_endpoint(client: TestClient | None = None) -> None:
    fake_db = FakeFirestore()
    fake_db.collections["workflows"]["wf_rej"] = {
        "id": "wf_rej",
        "report_id": "lost_1",
        "claimant_uid": "u_c",
        "finder_uid": "u_f",
        "item_title": "Keys",
        "current_stage": WorkflowStage.OWNERSHIP_VERIFICATION.value,
        "status": WorkflowStatus.AWAITING_HUMAN_APPROVAL.value,
        "created_at": "2026-12-10T00:00:00Z",
        "updated_at": "2026-12-10T00:00:00Z",
    }
    app = create_app()
    with (
        patch("app.core.firebase.init_firebase_admin", return_value=None),
        patch("app.core.security.get_firestore_client", return_value=fake_db),
        patch("app.services.user_service.get_firestore_client", return_value=fake_db),
        patch("app.services.workflow_service.get_firestore_client", return_value=fake_db),
        patch(
            "app.core.security.verify_firebase_id_token",
            return_value={"uid": "u_f", "email": "finder@findback.ai"},
        ),
    ):
        with TestClient(app) as tc:
            res = tc.post(
                "/api/workflows/wf_rej/reject",
                headers={"Authorization": "Bearer tok"},
                json={"reason": "Key count did not match."},
            )
    assert res.status_code == 200
    assert res.json()["data"]["status"] == WorkflowStatus.REJECTED.value
