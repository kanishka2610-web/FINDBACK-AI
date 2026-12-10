"""Recovery case endpoints mounted at /api/recoveries."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field

from app.core.security import AuthenticatedUser, get_current_user
from app.services.recovery_service import RecoveryService, RecoveryStatus

router = APIRouter(prefix="/api/recoveries", tags=["Recovery Cases"])


class ScheduleHandoverBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    handover_location: str = Field(..., min_length=3, max_length=200)
    scheduled_at: str = Field(..., min_length=8, max_length=64)


class UpdateStatusBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: RecoveryStatus


class ConsentBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    consent: bool


class DisputeBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(..., min_length=5, max_length=500)


@router.get("")
def list_recovery_cases(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = RecoveryService()
    items = svc.list_for_user(current_user)
    return {"success": True, "data": [i.model_dump() for i in items]}


@router.get("/{case_id}")
def get_recovery_case(
    case_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = RecoveryService()
    res = svc.get_case(case_id, current_user)
    return {"success": True, "data": res.model_dump()}


@router.post("/{case_id}/schedule")
def schedule_handover(
    case_id: str,
    payload: ScheduleHandoverBody,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = RecoveryService()
    res = svc.schedule_handover(
        case_id, payload.handover_location, payload.scheduled_at, current_user
    )
    return {"success": True, "data": res.model_dump()}


@router.patch("/{case_id}/status")
def update_recovery_status(
    case_id: str,
    payload: UpdateStatusBody,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = RecoveryService()
    res = svc.update_status(case_id, payload.status, current_user)
    return {"success": True, "data": res.model_dump()}


@router.post("/{case_id}/consent")
def set_contact_consent(
    case_id: str,
    payload: ConsentBody,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = RecoveryService()
    res = svc.update_contact_consent(case_id, payload.consent, current_user)
    return {"success": True, "data": res.model_dump()}


@router.post("/{case_id}/confirm")
def confirm_recovery(
    case_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = RecoveryService()
    res = svc.confirm_recovery(case_id, current_user)
    return {"success": True, "data": res.model_dump()}


@router.post("/{case_id}/dispute")
def report_dispute(
    case_id: str,
    payload: DisputeBody,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = RecoveryService()
    res = svc.report_dispute(case_id, payload.reason, current_user)
    return {"success": True, "data": res.model_dump()}
