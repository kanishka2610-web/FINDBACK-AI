"""Central Workflow Orchestrator managing the 6-stage agentic recovery pipeline."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, status
from pydantic import BaseModel, Field

from app.agents.match_discovery_agent import MatchDiscoveryAgent
from app.agents.notification_agent import NotificationAgent
from app.agents.recovery_coordination_agent import RecoveryCoordinationAgent
from app.agents.report_analysis_agent import ReportAnalysisAgent
from app.agents.state_machine import (
    WorkflowStage,
    WorkflowStatus,
    validate_transition,
)
from app.agents.verification_assistant import VerificationAssistant
from app.core.firebase import get_firestore_client
from app.core.security import AuthenticatedUser
from app.services.matching_service import MatchRecord
from app.services.report_service import get_report_by_id
from app.services.user_service import write_audit_log
from app.utils.firestore_queries import stream_participant_docs, stream_where_eq

logger = logging.getLogger(__name__)

WORKFLOWS_COLLECTION = "workflows"
MAX_VERIFICATION_ATTEMPTS = 2


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class WorkflowEvent(BaseModel):
    stage: WorkflowStage
    agent: str
    action: str
    actor_uid: str
    note: str
    timestamp: str


class WorkflowState(BaseModel):
    id: str
    report_id: str
    match_id: str | None = None
    lost_report_id: str | None = None
    found_report_id: str | None = None
    claimant_uid: str
    finder_uid: str | None = None
    item_title: str = ""
    current_stage: WorkflowStage = WorkflowStage.REPORT_ANALYSIS
    status: WorkflowStatus = WorkflowStatus.IN_PROGRESS
    completed_stages: list[WorkflowStage] = Field(default_factory=list)
    candidate_matches: list[dict[str, Any]] = Field(default_factory=list)
    verification_questions: list[dict[str, str]] = Field(default_factory=list)
    verification_answers: list[dict[str, str]] = Field(default_factory=list)
    advisory_score: float | None = None
    advisory_summary: str | None = None
    attempt_count: int = 0
    max_attempts: int = MAX_VERIFICATION_ATTEMPTS
    human_approved: bool = False
    approved_by_uid: str | None = None
    rejection_reason: str | None = None
    recovery_case: dict[str, Any] | None = None
    events: list[WorkflowEvent] = Field(default_factory=list)
    created_at: str
    updated_at: str


class WorkflowService:
    """Central stateful orchestrator enforcing permissions, idempotency, and audit trails."""

    def __init__(
        self,
        analysis_agent: ReportAnalysisAgent | None = None,
        match_agent: MatchDiscoveryAgent | None = None,
        notification_agent: NotificationAgent | None = None,
        verification_assistant: VerificationAssistant | None = None,
        recovery_agent: RecoveryCoordinationAgent | None = None,
    ) -> None:
        self.analysis_agent = analysis_agent or ReportAnalysisAgent()
        self.match_agent = match_agent or MatchDiscoveryAgent()
        self.notification_agent = notification_agent or NotificationAgent()
        self.verification_assistant = verification_assistant or VerificationAssistant()
        self.recovery_agent = recovery_agent or RecoveryCoordinationAgent()

    def _save(self, state: WorkflowState) -> WorkflowState:
        state.updated_at = _utc_now_iso()
        db = get_firestore_client()
        db.collection(WORKFLOWS_COLLECTION).document(state.id).set(state.model_dump())
        return state

    def _append_event(
        self,
        state: WorkflowState,
        *,
        stage: WorkflowStage,
        agent: str,
        action: str,
        actor_uid: str,
        note: str,
    ) -> None:
        state.events.append(
            WorkflowEvent(
                stage=stage,
                agent=agent,
                action=action,
                actor_uid=actor_uid,
                note=note,
                timestamp=_utc_now_iso(),
            )
        )
        write_audit_log(
            actor_uid=actor_uid,
            action=f"workflow.{action}",
            target_collection=WORKFLOWS_COLLECTION,
            target_id=state.id,
            metadata={"stage": stage.value, "agent": agent, "note": note},
        )

    def _load(self, workflow_id: str) -> WorkflowState:
        db = get_firestore_client()
        snap = db.collection(WORKFLOWS_COLLECTION).document(workflow_id).get()
        if not snap.exists:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "WORKFLOW_NOT_FOUND", "message": "Workflow not found."},
            )
        return WorkflowState.model_validate({**(snap.to_dict() or {}), "id": workflow_id})

    def _authorize_participant(self, state: WorkflowState, user: AuthenticatedUser) -> None:
        if user.role == "admin":
            return
        if user.uid not in (state.claimant_uid, state.finder_uid):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Not authorized for this workflow."},
            )

    def get_workflow(self, workflow_id: str, current_user: AuthenticatedUser) -> WorkflowState:
        state = self._load(workflow_id)
        self._authorize_participant(state, current_user)
        return state

    def list_workflows(self, current_user: AuthenticatedUser) -> list[WorkflowState]:
        db = get_firestore_client()
        items: list[WorkflowState] = []
        raw_docs = (
            [(snap.id, snap.to_dict() or {}) for snap in db.collection(WORKFLOWS_COLLECTION).stream()]
            if current_user.role == "admin"
            else stream_participant_docs(
                db, WORKFLOWS_COLLECTION, ("claimant_uid", "finder_uid"), current_user.uid
            )
        )
        for doc_id, doc in raw_docs:
            wf = WorkflowState.model_validate({**doc, "id": doc_id})
            if current_user.role == "admin" or current_user.uid in (wf.claimant_uid, wf.finder_uid):
                items.append(wf)
        items.sort(key=lambda w: w.updated_at, reverse=True)
        return items

    async def start_workflow_for_report(
        self,
        report_id: str,
        current_user: AuthenticatedUser,
        *,
        min_score: float = 50.0,
    ) -> WorkflowState:
        """Execute Stage 1 (Report Analysis) -> Stage 2 (Match Discovery) -> Stage 3 (Notification)."""
        report = get_report_by_id(report_id, requester=current_user)
        if not report.is_owner and current_user.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Only report owner or admin can start workflow."},
            )

        # Idempotency: return existing active workflow for this report if already started
        db = get_firestore_client()
        for snap in stream_where_eq(db, WORKFLOWS_COLLECTION, "report_id", report_id):
            data = snap.to_dict() or {}
            if data.get("report_id") == report_id and data.get("status") != WorkflowStatus.REJECTED.value:
                return WorkflowState.model_validate({**data, "id": snap.id})

        now_iso = _utc_now_iso()
        wf_id = f"wf_{uuid.uuid4().hex[:12]}"
        state = WorkflowState(
            id=wf_id,
            report_id=report_id,
            claimant_uid=report.reporter_id if report.type == "lost" else current_user.uid,
            finder_uid=report.reporter_id if report.type == "found" else None,
            item_title=report.title,
            current_stage=WorkflowStage.REPORT_ANALYSIS,
            status=WorkflowStatus.IN_PROGRESS,
            created_at=now_iso,
            updated_at=now_iso,
        )

        # Stage 1: Report Analysis Agent
        enrichment = await self.analysis_agent.execute(report)
        state.completed_stages.append(WorkflowStage.REPORT_ANALYSIS)
        self._append_event(
            state,
            stage=WorkflowStage.REPORT_ANALYSIS,
            agent=self.analysis_agent.name,
            action="report_analyzed",
            actor_uid=current_user.uid,
            note=f"Report analysis completed (status={enrichment.status}).",
        )

        # Stage 2: Match Discovery Agent
        state.current_stage = WorkflowStage.MATCH_DISCOVERY
        matches: list[MatchRecord] = self.match_agent.execute(report_id, min_score=min_score)
        state.completed_stages.append(WorkflowStage.MATCH_DISCOVERY)
        state.candidate_matches = [
            {
                "id": m.id,
                "final_score": m.final_score,
                "match_category": m.match_category,
                "lost_report_id": m.lost_report_id,
                "found_report_id": m.found_report_id,
                "lost_title": m.lost_title,
                "found_title": m.found_title,
                "match_reasons": m.match_reasons,
            }
            for m in matches[:5]
        ]
        self._append_event(
            state,
            stage=WorkflowStage.MATCH_DISCOVERY,
            agent=self.match_agent.name,
            action="matches_discovered",
            actor_uid=current_user.uid,
            note=f"Discovered {len(matches)} candidate match(es) >= {min_score}.",
        )

        # Stage 3: Match Notification Agent
        if matches:
            top = matches[0]
            state.match_id = top.id
            state.lost_report_id = top.lost_report_id
            state.found_report_id = top.found_report_id
            state.claimant_uid = top.lost_reporter_id
            state.finder_uid = top.found_reporter_id
            state.current_stage = WorkflowStage.MATCH_NOTIFICATION
            validate_transition(state.status, WorkflowStatus.AWAITING_MATCH_DECISION)
            state.status = WorkflowStatus.AWAITING_MATCH_DECISION
            self.notification_agent.notify_match_discovered(top, wf_id)
            state.completed_stages.append(WorkflowStage.MATCH_NOTIFICATION)
            self._append_event(
                state,
                stage=WorkflowStage.MATCH_NOTIFICATION,
                agent=self.notification_agent.name,
                action="match_notified",
                actor_uid=current_user.uid,
                note=f"Notified both parties for match {top.id} without leaking contact details.",
            )

        return self._save(state)

    def accept_match(
        self,
        workflow_id: str,
        current_user: AuthenticatedUser,
        *,
        match_id: str | None = None,
    ) -> WorkflowState:
        """Stage 3 -> Stage 4: Claimant accepts a match and receives private verification questions."""
        state = self._load(workflow_id)
        self._authorize_participant(state, current_user)

        if (
            state.current_stage == WorkflowStage.OWNERSHIP_VERIFICATION
            and state.status == WorkflowStatus.AWAITING_VERIFICATION_ANSWERS
        ):
            # Idempotent repeat call
            return state

        validate_transition(state.status, WorkflowStatus.AWAITING_VERIFICATION_ANSWERS)

        if match_id:
            chosen = next((m for m in state.candidate_matches if m["id"] == match_id), None)
            if chosen:
                state.match_id = chosen["id"]
                state.lost_report_id = chosen["lost_report_id"]
                state.found_report_id = chosen["found_report_id"]

        if not state.found_report_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "NO_FOUND_REPORT", "message": "No matched found report selected."},
            )

        questions = self.verification_assistant.build_questions(state.found_report_id)
        state.verification_questions = questions
        state.current_stage = WorkflowStage.OWNERSHIP_VERIFICATION
        state.status = WorkflowStatus.AWAITING_VERIFICATION_ANSWERS
        self._append_event(
            state,
            stage=WorkflowStage.OWNERSHIP_VERIFICATION,
            agent=self.verification_assistant.name,
            action="verification_questions_generated",
            actor_uid=current_user.uid,
            note=f"Generated {len(questions)} non-leading verification questions.",
        )
        return self._save(state)

    def submit_verification_answers(
        self,
        workflow_id: str,
        answers: list[dict[str, str]],
        current_user: AuthenticatedUser,
    ) -> WorkflowState:
        """Stage 4: Claimant submits answers; assistant provides advisory score for human approval."""
        state = self._load(workflow_id)
        if current_user.role != "admin" and current_user.uid != state.claimant_uid:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Only the claimant can submit verification answers."},
            )

        if state.attempt_count >= state.max_attempts:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "VERIFICATION_RATE_LIMITED",
                    "message": f"Maximum verification attempts ({state.max_attempts}) exceeded.",
                },
            )

        validate_transition(state.status, WorkflowStatus.AWAITING_HUMAN_APPROVAL)
        if not state.found_report_id:
            raise HTTPException(status_code=400, detail={"code": "MISSING_MATCH", "message": "Missing found report."})

        advisory = self.verification_assistant.evaluate_advisory(state.found_report_id, answers)
        state.attempt_count += 1
        state.verification_answers = answers
        state.advisory_score = advisory["advisory_score"]
        state.advisory_summary = advisory["advisory_summary"]
        state.status = WorkflowStatus.AWAITING_HUMAN_APPROVAL

        # IMPORTANT SAFETY INVARIANT: Never auto-approve ownership!
        state.human_approved = False

        if state.finder_uid:
            self.notification_agent.notify_human_approval_needed(
                state.finder_uid, state.id, state.item_title
            )

        self._append_event(
            state,
            stage=WorkflowStage.OWNERSHIP_VERIFICATION,
            agent=self.verification_assistant.name,
            action="verification_submitted",
            actor_uid=current_user.uid,
            note=(
                f"Attempt {state.attempt_count}/{state.max_attempts} scored advisory "
                f"{state.advisory_score}/100; queued for mandatory human approval."
            ),
        )
        return self._save(state)

    def approve_workflow(
        self,
        workflow_id: str,
        current_user: AuthenticatedUser,
        note: str = "",
    ) -> WorkflowState:
        """
        Human-in-the-loop approval (Finder or Admin ONLY).
        Transitions Stage 4 -> Stage 5 (RECOVERY_COORDINATION) and opens a recovery case.
        """
        state = self._load(workflow_id)
        if current_user.role != "admin" and current_user.uid != state.finder_uid:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "HUMAN_APPROVAL_FORBIDDEN",
                    "message": "Only the finder or an authorized administrator can approve ownership verification.",
                },
            )

        if state.status == WorkflowStatus.RECOVERY_ACTIVE and state.human_approved:
            # Idempotent approve
            return state

        validate_transition(state.status, WorkflowStatus.RECOVERY_ACTIVE)
        state.human_approved = True
        state.approved_by_uid = current_user.uid
        if WorkflowStage.OWNERSHIP_VERIFICATION not in state.completed_stages:
            state.completed_stages.append(WorkflowStage.OWNERSHIP_VERIFICATION)

        recovery_case = self.recovery_agent.open_case(
            workflow_id=state.id,
            match_id=state.match_id or "",
            lost_report_id=state.lost_report_id or "",
            found_report_id=state.found_report_id or "",
            claimant_uid=state.claimant_uid,
            finder_uid=state.finder_uid or "",
            approved_by_uid=current_user.uid,
        )
        state.recovery_case = recovery_case
        state.current_stage = WorkflowStage.RECOVERY_COORDINATION
        state.status = WorkflowStatus.RECOVERY_ACTIVE

        self._append_event(
            state,
            stage=WorkflowStage.RECOVERY_COORDINATION,
            agent=self.recovery_agent.name,
            action="human_approved_and_recovery_opened",
            actor_uid=current_user.uid,
            note=note or "Ownership approved by human reviewer; recovery case opened.",
        )
        return self._save(state)

    def reject_workflow(
        self,
        workflow_id: str,
        current_user: AuthenticatedUser,
        reason: str = "Rejected by reviewer",
    ) -> WorkflowState:
        """Human rejection or match dismissal."""
        state = self._load(workflow_id)
        if state.status == WorkflowStatus.AWAITING_HUMAN_APPROVAL:
            if current_user.role != "admin" and current_user.uid != state.finder_uid:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail={"code": "FORBIDDEN", "message": "Only finder or admin can reject verification."},
                )
        else:
            self._authorize_participant(state, current_user)

        if state.status == WorkflowStatus.REJECTED:
            return state

        validate_transition(state.status, WorkflowStatus.REJECTED)
        state.status = WorkflowStatus.REJECTED
        state.rejection_reason = reason
        self._append_event(
            state,
            stage=state.current_stage,
            agent="human_reviewer",
            action="workflow_rejected",
            actor_uid=current_user.uid,
            note=reason,
        )
        return self._save(state)

    def update_contact_consent(
        self,
        workflow_id: str,
        consent: bool,
        current_user: AuthenticatedUser,
    ) -> WorkflowState:
        """Require explicit consent from each party before contact info is shared."""
        state = self._load(workflow_id)
        self._authorize_participant(state, current_user)
        if state.status != WorkflowStatus.RECOVERY_ACTIVE or not state.recovery_case:
            raise HTTPException(status_code=409, detail={"code": "RECOVERY_NOT_ACTIVE", "message": "Recovery stage is not active."})

        if current_user.uid == state.claimant_uid:
            state.recovery_case["claimant_contact_consent"] = consent
        elif current_user.uid == state.finder_uid:
            state.recovery_case["finder_contact_consent"] = consent

        state.recovery_case["contact_unlocked"] = bool(
            state.recovery_case.get("claimant_contact_consent")
            and state.recovery_case.get("finder_contact_consent")
        )
        self.recovery_agent._tools.open_recovery_case(state.recovery_case["id"], state.recovery_case)
        self._append_event(
            state,
            stage=WorkflowStage.RECOVERY_COORDINATION,
            agent=self.recovery_agent.name,
            action="contact_consent_updated",
            actor_uid=current_user.uid,
            note=f"Consent set to {consent} (mutual unlock={state.recovery_case['contact_unlocked']}).",
        )
        return self._save(state)

    def propose_handover(
        self,
        workflow_id: str,
        safe_location: str,
        scheduled_at: str,
        current_user: AuthenticatedUser,
    ) -> WorkflowState:
        state = self._load(workflow_id)
        self._authorize_participant(state, current_user)
        if state.status != WorkflowStatus.RECOVERY_ACTIVE or not state.recovery_case:
            raise HTTPException(status_code=409, detail={"code": "RECOVERY_NOT_ACTIVE", "message": "Recovery stage is not active."})

        state.recovery_case["handover_location"] = safe_location
        state.recovery_case["handover_scheduled_at"] = scheduled_at
        state.recovery_case["handover_status"] = "scheduled"
        self.recovery_agent._tools.open_recovery_case(state.recovery_case["id"], state.recovery_case)
        self._append_event(
            state,
            stage=WorkflowStage.RECOVERY_COORDINATION,
            agent=self.recovery_agent.name,
            action="handover_proposed",
            actor_uid=current_user.uid,
            note=f"Proposed public handover at {safe_location} ({scheduled_at}).",
        )
        return self._save(state)

    def confirm_recovery(
        self,
        workflow_id: str,
        current_user: AuthenticatedUser,
    ) -> WorkflowState:
        """Stage 5 -> Stage 6 (CASE_CLOSURE) ONLY after dual confirmation (or admin closure)."""
        state = self._load(workflow_id)
        self._authorize_participant(state, current_user)
        if state.status == WorkflowStatus.CLOSED_RECOVERED:
            return state
        if state.status != WorkflowStatus.RECOVERY_ACTIVE or not state.recovery_case:
            raise HTTPException(status_code=409, detail={"code": "RECOVERY_NOT_ACTIVE", "message": "Recovery stage is not active."})

        if current_user.uid == state.claimant_uid:
            state.recovery_case["claimant_confirmed"] = True
        if current_user.uid == state.finder_uid:
            state.recovery_case["finder_confirmed"] = True

        both_confirmed = bool(
            state.recovery_case.get("claimant_confirmed")
            and state.recovery_case.get("finder_confirmed")
        )
        if both_confirmed or current_user.role == "admin":
            validate_transition(state.status, WorkflowStatus.CLOSED_RECOVERED)
            state.recovery_case["claimant_confirmed"] = True
            state.recovery_case["finder_confirmed"] = True
            state.recovery_case["handover_status"] = "completed"
            state.recovery_case["status"] = "recovered"
            state.current_stage = WorkflowStage.CASE_CLOSURE
            state.status = WorkflowStatus.CLOSED_RECOVERED
            if WorkflowStage.RECOVERY_COORDINATION not in state.completed_stages:
                state.completed_stages.append(WorkflowStage.RECOVERY_COORDINATION)
            if WorkflowStage.CASE_CLOSURE not in state.completed_stages:
                state.completed_stages.append(WorkflowStage.CASE_CLOSURE)

            if state.lost_report_id and state.found_report_id:
                self.recovery_agent.close_as_recovered(
                    case_id=state.recovery_case["id"],
                    lost_report_id=state.lost_report_id,
                    found_report_id=state.found_report_id,
                    actor_uid=current_user.uid,
                )
            if state.finder_uid:
                self.notification_agent.notify_recovery_closed(
                    state.claimant_uid, state.finder_uid, state.id, state.item_title
                )
            self._append_event(
                state,
                stage=WorkflowStage.CASE_CLOSURE,
                agent=self.recovery_agent.name,
                action="case_closed_recovered",
                actor_uid=current_user.uid,
                note="Dual confirmation complete; reports closed as recovered.",
            )
        else:
            self.recovery_agent._tools.open_recovery_case(state.recovery_case["id"], state.recovery_case)
            self._append_event(
                state,
                stage=WorkflowStage.RECOVERY_COORDINATION,
                agent=self.recovery_agent.name,
                action="partial_recovery_confirmation",
                actor_uid=current_user.uid,
                note="One party confirmed recovery; awaiting counterpart confirmation.",
            )

        return self._save(state)
