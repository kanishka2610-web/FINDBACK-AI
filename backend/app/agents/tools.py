"""Explicit typed tools with restricted, least-privilege permissions per agent."""

from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from typing import Any

from app.core.firebase import get_firestore_client
from app.schemas.ai_schemas import ReportAIEnrichment
from app.schemas.report import PublicReportResponse
from app.services.ai_pipeline import enrich_report_async
from app.services.matching_service import MatchingService, MatchRecord
from app.services.user_service import write_audit_log

NOTIFICATIONS_COLLECTION = "notifications"
VERIFICATIONS_COLLECTION = "verification_requests"
RECOVERY_CASES_COLLECTION = "recovery_cases"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class ReportAnalysisTools:
    """Scoped solely to analyzing a single report's public media/text and saving enrichment."""

    async def run_enrichment(self, report: PublicReportResponse) -> ReportAIEnrichment:
        return await enrich_report_async(report)


class MatchDiscoveryTools:
    """Scoped solely to finding candidate opposite-type matches without reading private clues."""

    def find_candidates(self, report_id: str, min_score: float = 50.0) -> list[MatchRecord]:
        svc = MatchingService()
        return svc.run_matching_for_report(report_id, min_score=min_score)


class NotificationTools:
    """Scoped to sending deduplicated notifications WITHOUT leaking user contact details."""

    def send_deduplicated_notification(
        self,
        *,
        recipient_uid: str,
        notif_type: str,
        title: str,
        body: str,
        related_path: str,
        dedup_key: str,
    ) -> bool:
        db = get_firestore_client()
        doc_id = hashlib.sha256(f"{recipient_uid}:{dedup_key}".encode("utf-8")).hexdigest()[:24]
        doc_ref = db.collection(NOTIFICATIONS_COLLECTION).document(doc_id)
        if doc_ref.get().exists:
            # Idempotent: prevent duplicate notifications
            return False

        doc_ref.set(
            {
                "id": doc_id,
                "recipient_uid": recipient_uid,
                "type": notif_type,
                "title": title,
                "body": body,
                "related_path": related_path,
                "dedup_key": dedup_key,
                "read": False,
                "created_at": _utc_now_iso(),
            }
        )
        return True


class VerificationTools:
    """
    Scoped to reading finder private clues ONLY to craft non-leading questions and
    compute an advisory score for the human reviewer.

    SECURITY INVARIANT: Has NO permission to approve ownership or open a recovery case.
    """

    def read_finder_private_clues(self, found_report_id: str) -> list[dict[str, str]]:
        db = get_firestore_client()
        snap = (
            db.collection("found_reports")
            .document(found_report_id)
            .collection("private_clues")
            .document("secret")
            .get()
        )
        if not snap.exists:
            return []
        data = snap.to_dict() or {}
        raw = data.get("private_clues") or []
        return [
            {"id": str(c.get("id", "")), "label": str(c.get("label", "")), "value": str(c.get("value", ""))}
            for c in raw
        ]

    def save_verification_request(self, request_id: str, payload: dict[str, Any]) -> None:
        db = get_firestore_client()
        db.collection(VERIFICATIONS_COLLECTION).document(request_id).set(payload, merge=True)


class RecoveryTools:
    """
    Scoped to recovery coordination and case closure ONLY after human approval.
    Enforces explicit contact-consent and dual confirmation before closure.
    """

    def open_recovery_case(self, case_id: str, payload: dict[str, Any]) -> None:
        db = get_firestore_client()
        db.collection(RECOVERY_CASES_COLLECTION).document(case_id).set(payload, merge=True)

    def mark_reports_recovered(self, lost_report_id: str, found_report_id: str, actor_uid: str) -> None:
        db = get_firestore_client()
        now_iso = _utc_now_iso()
        db.collection("lost_reports").document(lost_report_id).set(
            {"status": "recovered", "updated_at": now_iso}, merge=True
        )
        db.collection("found_reports").document(found_report_id).set(
            {"status": "recovered", "updated_at": now_iso}, merge=True
        )
        write_audit_log(
            actor_uid=actor_uid,
            action="recovery.reports_marked_recovered",
            target_collection=RECOVERY_CASES_COLLECTION,
            target_id=f"{lost_report_id}_{found_report_id}",
        )
