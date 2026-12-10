"""Agentic recovery workflow API endpoints mounted at /api/workflows."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field

from app.core.rate_limit import rate_limit_dependency
from app.core.security import AuthenticatedUser, get_current_user
from app.services.workflow_service import WorkflowService

router = APIRouter(prefix="/api/workflows", tags=["Agentic Workflows"])


class ApproveWorkflowRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    note: str = Field(default="", max_length=400)


class RejectWorkflowRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(default="Rejected by reviewer", min_length=3, max_length=400)


class AcceptMatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    match_id: str | None = None


class VerificationAnswerInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: str = Field(..., min_length=1, max_length=64)
    response: str = Field(..., min_length=1, max_length=800)


class SubmitVerificationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answers: list[VerificationAnswerInput] = Field(..., min_length=1, max_length=10)


class ContactConsentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    consent: bool


class ProposeHandoverRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    safe_location: str = Field(..., min_length=3, max_length=200)
    scheduled_at: str = Field(..., min_length=8, max_length=64)


@router.get("")
def list_workflows(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = WorkflowService()
    items = svc.list_workflows(current_user)
    return {"success": True, "data": [w.model_dump() for w in items]}


@router.post(
    "/start/{report_id}",
    dependencies=[Depends(rate_limit_dependency("wf_start", max_requests=20, window_seconds=60))],
)
async def start_workflow(
    report_id: str,
    min_score: float = Query(default=50.0, ge=0.0, le=100.0),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = WorkflowService()
    state = await svc.start_workflow_for_report(report_id, current_user, min_score=min_score)
    return {"success": True, "data": state.model_dump()}


@router.get("/{workflow_id}")
def get_workflow(
    workflow_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = WorkflowService()
    state = svc.get_workflow(workflow_id, current_user)
    return {"success": True, "data": state.model_dump()}


@router.post("/{workflow_id}/accept-match")
def accept_match(
    workflow_id: str,
    payload: AcceptMatchRequest | None = None,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = WorkflowService()
    state = svc.accept_match(
        workflow_id,
        current_user,
        match_id=payload.match_id if payload else None,
    )
    return {"success": True, "data": state.model_dump()}


@router.post("/{workflow_id}/submit-verification")
def submit_verification(
    workflow_id: str,
    payload: SubmitVerificationRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = WorkflowService()
    state = svc.submit_verification_answers(
        workflow_id,
        [a.model_dump() for a in payload.answers],
        current_user,
    )
    return {"success": True, "data": state.model_dump()}


@router.post(
    "/{workflow_id}/approve",
    dependencies=[Depends(rate_limit_dependency("wf_review", max_requests=20, window_seconds=60))],
)
def approve_workflow(
    workflow_id: str,
    payload: ApproveWorkflowRequest | None = None,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = WorkflowService()
    state = svc.approve_workflow(
        workflow_id,
        current_user,
        note=payload.note if payload else "",
    )
    return {"success": True, "data": state.model_dump()}


@router.post(
    "/{workflow_id}/reject",
    dependencies=[Depends(rate_limit_dependency("wf_review", max_requests=20, window_seconds=60))],
)
def reject_workflow(
    workflow_id: str,
    payload: RejectWorkflowRequest | None = None,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = WorkflowService()
    state = svc.reject_workflow(
        workflow_id,
        current_user,
        reason=payload.reason if payload else "Rejected by reviewer",
    )
    return {"success": True, "data": state.model_dump()}


@router.post("/{workflow_id}/consent-contact")
def consent_contact(
    workflow_id: str,
    payload: ContactConsentRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = WorkflowService()
    state = svc.update_contact_consent(workflow_id, payload.consent, current_user)
    return {"success": True, "data": state.model_dump()}


@router.post("/{workflow_id}/handover")
def propose_handover(
    workflow_id: str,
    payload: ProposeHandoverRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = WorkflowService()
    state = svc.propose_handover(
        workflow_id,
        payload.safe_location,
        payload.scheduled_at,
        current_user,
    )
    return {"success": True, "data": state.model_dump()}


@router.post("/{workflow_id}/confirm-recovery")
def confirm_recovery(
    workflow_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = WorkflowService()
    state = svc.confirm_recovery(workflow_id, current_user)
    return {"success": True, "data": state.model_dump()}
