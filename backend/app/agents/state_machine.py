"""Formal 6-stage state machine for the FindBack AI agentic recovery workflow."""

from __future__ import annotations

from enum import Enum

from fastapi import HTTPException, status


class WorkflowStage(str, Enum):
    REPORT_ANALYSIS = "REPORT_ANALYSIS"
    MATCH_DISCOVERY = "MATCH_DISCOVERY"
    MATCH_NOTIFICATION = "MATCH_NOTIFICATION"
    OWNERSHIP_VERIFICATION = "OWNERSHIP_VERIFICATION"
    RECOVERY_COORDINATION = "RECOVERY_COORDINATION"
    CASE_CLOSURE = "CASE_CLOSURE"


class WorkflowStatus(str, Enum):
    IN_PROGRESS = "in_progress"
    AWAITING_MATCH_DECISION = "awaiting_match_decision"
    AWAITING_VERIFICATION_ANSWERS = "awaiting_verification_answers"
    AWAITING_HUMAN_APPROVAL = "awaiting_human_approval"
    RECOVERY_ACTIVE = "recovery_active"
    CLOSED_RECOVERED = "closed_recovered"
    REJECTED = "rejected"


STAGE_ORDER: list[WorkflowStage] = [
    WorkflowStage.REPORT_ANALYSIS,
    WorkflowStage.MATCH_DISCOVERY,
    WorkflowStage.MATCH_NOTIFICATION,
    WorkflowStage.OWNERSHIP_VERIFICATION,
    WorkflowStage.RECOVERY_COORDINATION,
    WorkflowStage.CASE_CLOSURE,
]

ALLOWED_TRANSITIONS: dict[WorkflowStatus, set[WorkflowStatus]] = {
    WorkflowStatus.IN_PROGRESS: {
        WorkflowStatus.AWAITING_MATCH_DECISION,
        WorkflowStatus.IN_PROGRESS,
        WorkflowStatus.REJECTED,
    },
    WorkflowStatus.AWAITING_MATCH_DECISION: {
        WorkflowStatus.AWAITING_VERIFICATION_ANSWERS,
        WorkflowStatus.REJECTED,
    },
    WorkflowStatus.AWAITING_VERIFICATION_ANSWERS: {
        WorkflowStatus.AWAITING_HUMAN_APPROVAL,
        WorkflowStatus.REJECTED,
    },
    WorkflowStatus.AWAITING_HUMAN_APPROVAL: {
        WorkflowStatus.RECOVERY_ACTIVE,
        WorkflowStatus.AWAITING_VERIFICATION_ANSWERS,  # allow retry if attempts remain
        WorkflowStatus.REJECTED,
    },
    WorkflowStatus.RECOVERY_ACTIVE: {
        WorkflowStatus.CLOSED_RECOVERED,
        WorkflowStatus.REJECTED,
    },
    WorkflowStatus.CLOSED_RECOVERED: set(),
    WorkflowStatus.REJECTED: set(),
}


def validate_transition(current: WorkflowStatus, target: WorkflowStatus) -> None:
    """Enforce deterministic state machine transitions."""
    if target not in ALLOWED_TRANSITIONS.get(current, set()):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "INVALID_WORKFLOW_TRANSITION",
                "message": f"Cannot transition workflow from '{current.value}' to '{target.value}'.",
            },
        )
