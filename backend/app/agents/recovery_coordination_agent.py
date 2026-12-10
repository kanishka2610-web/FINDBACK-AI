"""Stage 5 & 6: Recovery Coordination Agent."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from app.agents.tools import RecoveryTools


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class RecoveryCoordinationAgent:
    name = "recovery_coordination_agent"

    def __init__(self, tools: RecoveryTools | None = None) -> None:
        self._tools = tools or RecoveryTools()

    def open_case(
        self,
        *,
        workflow_id: str,
        match_id: str,
        lost_report_id: str,
        found_report_id: str,
        claimant_uid: str,
        finder_uid: str,
        approved_by_uid: str,
    ) -> dict[str, Any]:
        case_id = f"rec_{workflow_id}"
        now_iso = _utc_now_iso()
        case_doc: dict[str, Any] = {
            "id": case_id,
            "workflow_id": workflow_id,
            "match_id": match_id,
            "lost_report_id": lost_report_id,
            "found_report_id": found_report_id,
            "claimant_uid": claimant_uid,
            "finder_uid": finder_uid,
            "approved_by_uid": approved_by_uid,
            "claimant_contact_consent": False,
            "finder_contact_consent": False,
            "contact_unlocked": False,
            "handover_location": None,
            "handover_scheduled_at": None,
            "handover_status": "awaiting_plan",
            "claimant_confirmed": False,
            "finder_confirmed": False,
            "status": "open",
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        self._tools.open_recovery_case(case_id, case_doc)
        return case_doc

    def close_as_recovered(
        self,
        *,
        case_id: str,
        lost_report_id: str,
        found_report_id: str,
        actor_uid: str,
    ) -> None:
        now_iso = _utc_now_iso()
        self._tools.open_recovery_case(
            case_id,
            {
                "handover_status": "completed",
                "status": "recovered",
                "closed_at": now_iso,
                "updated_at": now_iso,
            },
        )
        self._tools.mark_reports_recovered(lost_report_id, found_report_id, actor_uid)
