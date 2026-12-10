"""Recovery case management with 7-state transitions, contact consent, handover, and disputes."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import HTTPException, status
from pydantic import BaseModel

from app.core.firebase import get_firestore_client
from app.core.security import AuthenticatedUser
from app.services.notification_service import NotificationService
from app.services.user_service import write_audit_log
from app.utils.firestore_queries import stream_participant_docs
from app.utils.privacy import sanitize_public_address_label, sanitize_public_text

RECOVERY_CASES_COLLECTION = "recovery_cases"
DISPUTES_COLLECTION = "disputes"

RecoveryStatus = Literal[
    "pending",
    "approved",
    "handover_scheduled",
    "handover_in_progress",
    "recovered",
    "disputed",
    "cancelled",
]

ALLOWED_RECOVERY_TRANSITIONS: dict[RecoveryStatus, set[RecoveryStatus]] = {
    "pending": {"approved", "cancelled"},
    "approved": {"handover_scheduled", "disputed", "cancelled"},
    "handover_scheduled": {"handover_in_progress", "disputed", "cancelled"},
    "handover_in_progress": {"recovered", "disputed", "cancelled"},
    "disputed": {"approved", "recovered", "cancelled"},
    "recovered": set(),
    "cancelled": set(),
}


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class RecoveryCaseRecord(BaseModel):
    id: str
    verification_request_id: str
    match_id: str
    lost_report_id: str
    found_report_id: str
    claimant_uid: str
    finder_uid: str
    item_title: str
    status: RecoveryStatus
    handover_location: str | None = None
    scheduled_at: str | None = None
    claimant_consent: bool = False
    finder_consent: bool = False
    contact_unlocked: bool = False
    claimant_confirmed: bool = False
    finder_confirmed: bool = False
    dispute_reason: str | None = None
    approved_by_uid: str
    created_at: str
    updated_at: str


def validate_recovery_transition(current: RecoveryStatus, target: RecoveryStatus) -> None:
    if target not in ALLOWED_RECOVERY_TRANSITIONS.get(current, set()):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "INVALID_RECOVERY_TRANSITION",
                "message": f"Cannot transition recovery case from '{current}' to '{target}'.",
            },
        )


class RecoveryService:
    def __init__(self, notifications: NotificationService | None = None) -> None:
        self._notifications = notifications or NotificationService()

    def _load(self, case_id: str) -> dict[str, Any]:
        db = get_firestore_client()
        snap = db.collection(RECOVERY_CASES_COLLECTION).document(case_id).get()
        if not snap.exists:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "RECOVERY_NOT_FOUND", "message": "Recovery case not found."},
            )
        return {**(snap.to_dict() or {}), "id": case_id}

    def _authorize(self, doc: dict[str, Any], user: AuthenticatedUser) -> None:
        if user.role == "admin":
            return
        if user.uid not in (doc.get("claimant_uid"), doc.get("finder_uid")):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Not authorized for this recovery case."},
            )

    def create_case_from_approval(
        self,
        *,
        verification_request_id: str,
        match_id: str,
        lost_report_id: str,
        found_report_id: str,
        claimant_uid: str,
        finder_uid: str,
        item_title: str,
        approved_by_uid: str,
    ) -> RecoveryCaseRecord:
        db = get_firestore_client()
        case_id = f"rec_{uuid.uuid4().hex[:12]}"
        now_iso = _utc_now_iso()
        record = RecoveryCaseRecord(
            id=case_id,
            verification_request_id=verification_request_id,
            match_id=match_id,
            lost_report_id=lost_report_id,
            found_report_id=found_report_id,
            claimant_uid=claimant_uid,
            finder_uid=finder_uid,
            item_title=item_title,
            status="approved",
            approved_by_uid=approved_by_uid,
            created_at=now_iso,
            updated_at=now_iso,
        )
        db.collection(RECOVERY_CASES_COLLECTION).document(case_id).set(record.model_dump())
        write_audit_log(
            actor_uid=approved_by_uid,
            action="recovery.case_created",
            target_collection=RECOVERY_CASES_COLLECTION,
            target_id=case_id,
        )
        return record

    def list_for_user(self, current_user: AuthenticatedUser) -> list[RecoveryCaseRecord]:
        db = get_firestore_client()
        items: list[RecoveryCaseRecord] = []
        raw_docs = (
            [(snap.id, snap.to_dict() or {}) for snap in db.collection(RECOVERY_CASES_COLLECTION).stream()]
            if current_user.role == "admin"
            else stream_participant_docs(
                db, RECOVERY_CASES_COLLECTION, ("claimant_uid", "finder_uid"), current_user.uid
            )
        )
        for doc_id, doc_raw in raw_docs:
            doc = {**doc_raw, "id": doc_id}
            if current_user.role == "admin" or current_user.uid in (
                doc.get("claimant_uid"),
                doc.get("finder_uid"),
            ):
                items.append(RecoveryCaseRecord.model_validate(doc))
        items.sort(key=lambda r: r.updated_at, reverse=True)
        return items

    def get_case(self, case_id: str, current_user: AuthenticatedUser) -> RecoveryCaseRecord:
        doc = self._load(case_id)
        self._authorize(doc, current_user)
        return RecoveryCaseRecord.model_validate(doc)

    def schedule_handover(
        self,
        case_id: str,
        handover_location: str,
        scheduled_at: str,
        current_user: AuthenticatedUser,
    ) -> RecoveryCaseRecord:
        doc = self._load(case_id)
        self._authorize(doc, current_user)
        validate_recovery_transition(doc["status"], "handover_scheduled")

        # Never reveal private home street addresses
        safe_location = sanitize_public_address_label(handover_location)
        now_iso = _utc_now_iso()
        updates = {
            "handover_location": safe_location,
            "scheduled_at": scheduled_at,
            "status": "handover_scheduled",
            "updated_at": now_iso,
        }
        db = get_firestore_client()
        db.collection(RECOVERY_CASES_COLLECTION).document(case_id).set(updates, merge=True)
        write_audit_log(
            actor_uid=current_user.uid,
            action="recovery.handover_scheduled",
            target_collection=RECOVERY_CASES_COLLECTION,
            target_id=case_id,
            metadata={"safe_location": safe_location, "scheduled_at": scheduled_at},
        )
        for uid in (doc["claimant_uid"], doc["finder_uid"]):
            self._notifications.notify(
                recipient_uid=uid,
                event_type="handover_scheduled",
                title=f"Handover Scheduled: {doc['item_title']}",
                body=f"Public meetup proposed at {safe_location} ({scheduled_at}).",
                deep_link="/verification",
                dedup_key=f"handover:{case_id}:{scheduled_at}",
            )
        return RecoveryCaseRecord.model_validate({**doc, **updates})

    def update_status(
        self,
        case_id: str,
        next_status: RecoveryStatus,
        current_user: AuthenticatedUser,
    ) -> RecoveryCaseRecord:
        doc = self._load(case_id)
        self._authorize(doc, current_user)
        if next_status == "recovered":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "USE_CONFIRM_ENDPOINT", "message": "Use mutual confirmation to mark recovered."},
            )
        validate_recovery_transition(doc["status"], next_status)
        updates = {"status": next_status, "updated_at": _utc_now_iso()}
        db = get_firestore_client()
        db.collection(RECOVERY_CASES_COLLECTION).document(case_id).set(updates, merge=True)
        write_audit_log(
            actor_uid=current_user.uid,
            action=f"recovery.status_{next_status}",
            target_collection=RECOVERY_CASES_COLLECTION,
            target_id=case_id,
        )
        return RecoveryCaseRecord.model_validate({**doc, **updates})

    def update_contact_consent(
        self,
        case_id: str,
        consent: bool,
        current_user: AuthenticatedUser,
    ) -> RecoveryCaseRecord:
        doc = self._load(case_id)
        self._authorize(doc, current_user)
        claimant_consent = bool(doc.get("claimant_consent", False))
        finder_consent = bool(doc.get("finder_consent", False))

        if current_user.uid == doc["claimant_uid"]:
            claimant_consent = consent
        elif current_user.uid == doc["finder_uid"]:
            finder_consent = consent

        unlocked = claimant_consent and finder_consent
        updates = {
            "claimant_consent": claimant_consent,
            "finder_consent": finder_consent,
            "contact_unlocked": unlocked,
            "updated_at": _utc_now_iso(),
        }
        db = get_firestore_client()
        db.collection(RECOVERY_CASES_COLLECTION).document(case_id).set(updates, merge=True)
        write_audit_log(
            actor_uid=current_user.uid,
            action="recovery.contact_consent",
            target_collection=RECOVERY_CASES_COLLECTION,
            target_id=case_id,
            metadata={"consent": consent, "unlocked": unlocked},
        )
        return RecoveryCaseRecord.model_validate({**doc, **updates})

    def confirm_recovery(
        self,
        case_id: str,
        current_user: AuthenticatedUser,
    ) -> RecoveryCaseRecord:
        doc = self._load(case_id)
        self._authorize(doc, current_user)
        current_status: RecoveryStatus = doc["status"]
        if current_status == "recovered":
            return RecoveryCaseRecord.model_validate(doc)

        if current_status not in ("handover_scheduled", "handover_in_progress", "disputed"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "HANDOVER_NOT_READY",
                    "message": "Schedule handover before confirming item recovery.",
                },
            )

        claimant_confirmed = bool(doc.get("claimant_confirmed", False))
        finder_confirmed = bool(doc.get("finder_confirmed", False))
        if current_user.uid == doc["claimant_uid"]:
            claimant_confirmed = True
        if current_user.uid == doc["finder_uid"]:
            finder_confirmed = True

        both_confirmed = claimant_confirmed and finder_confirmed
        now_iso = _utc_now_iso()
        updates: dict[str, Any] = {
            "claimant_confirmed": claimant_confirmed,
            "finder_confirmed": finder_confirmed,
            "updated_at": now_iso,
        }

        db = get_firestore_client()
        if both_confirmed or current_user.role == "admin":
            if current_status == "handover_scheduled":
                validate_recovery_transition("handover_scheduled", "handover_in_progress")
                validate_recovery_transition("handover_in_progress", "recovered")
            else:
                validate_recovery_transition(current_status, "recovered")
            updates["claimant_confirmed"] = True
            updates["finder_confirmed"] = True
            updates["status"] = "recovered"
            db.collection("lost_reports").document(doc["lost_report_id"]).set(
                {"status": "recovered", "updated_at": now_iso}, merge=True
            )
            db.collection("found_reports").document(doc["found_report_id"]).set(
                {"status": "recovered", "updated_at": now_iso}, merge=True
            )
            for uid in (doc["claimant_uid"], doc["finder_uid"]):
                self._notifications.notify(
                    recipient_uid=uid,
                    event_type="recovery_confirmed",
                    title=f"Recovery Confirmed: {doc['item_title']}",
                    body="Both parties confirmed handover. The item is marked recovered.",
                    deep_link="/dashboard",
                    dedup_key=f"recovered:{case_id}",
                )
        elif current_status == "handover_scheduled":
            updates["status"] = "handover_in_progress"

        db.collection(RECOVERY_CASES_COLLECTION).document(case_id).set(updates, merge=True)
        write_audit_log(
            actor_uid=current_user.uid,
            action="recovery.confirmation_recorded",
            target_collection=RECOVERY_CASES_COLLECTION,
            target_id=case_id,
            metadata={"status": updates.get("status", current_status)},
        )
        return RecoveryCaseRecord.model_validate({**doc, **updates})

    def report_dispute(
        self,
        case_id: str,
        reason: str,
        current_user: AuthenticatedUser,
    ) -> RecoveryCaseRecord:
        doc = self._load(case_id)
        self._authorize(doc, current_user)
        validate_recovery_transition(doc["status"], "disputed")

        safe_reason = sanitize_public_text(reason)
        now_iso = _utc_now_iso()
        updates = {
            "status": "disputed",
            "dispute_reason": safe_reason,
            "updated_at": now_iso,
        }
        db = get_firestore_client()
        db.collection(RECOVERY_CASES_COLLECTION).document(case_id).set(updates, merge=True)
        db.collection(DISPUTES_COLLECTION).add(
            {
                "recovery_case_id": case_id,
                "opened_by_uid": current_user.uid,
                "reason": safe_reason,
                "status": "open",
                "created_at": now_iso,
            }
        )
        write_audit_log(
            actor_uid=current_user.uid,
            action="recovery.disputed",
            target_collection=RECOVERY_CASES_COLLECTION,
            target_id=case_id,
            metadata={"reason": safe_reason},
        )
        return RecoveryCaseRecord.model_validate({**doc, **updates})
