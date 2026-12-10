"""Admin-only RBAC endpoints for users, reports moderation, disputes, and audit logs."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.firebase import get_firestore_client
from app.core.security import AuthenticatedUser, require_admin
from app.schemas.user import AdminRoleUpdateRequest
from app.services.user_service import set_user_role_by_admin, write_audit_log

router = APIRouter(prefix="/admin", tags=["Admin"])


class ModerateReportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["open", "flagged", "archived"]
    note: str = Field(default="", max_length=300)


class UserStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["active", "suspended"]


class ResolveDisputeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    resolution: Literal["resolved", "dismissed"] = "resolved"
    note: str = Field(default="Resolved by administrator", max_length=400)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@router.get("/users")
def list_users_admin(
    _admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, object]:
    db = get_firestore_client()
    docs = db.collection("users").limit(100).stream()
    items = [{**(d.to_dict() or {}), "uid": d.id} for d in docs]
    return {"success": True, "data": items}


@router.patch("/users/{uid}/role")
def update_user_role_admin(
    uid: str,
    payload: AdminRoleUpdateRequest,
    admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, object]:
    updated = set_user_role_by_admin(admin.uid, uid, payload.role)
    return {"success": True, "data": updated.model_dump()}


@router.patch("/users/{uid}/status")
def update_user_status_admin(
    uid: str,
    payload: UserStatusRequest,
    admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, object]:
    db = get_firestore_client()
    doc_ref = db.collection("users").document(uid)
    if not doc_ref.get().exists:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "USER_NOT_FOUND", "message": "User not found."},
        )
    doc_ref.set({"status": payload.status, "updated_at": _utc_now_iso()}, merge=True)
    write_audit_log(
        actor_uid=admin.uid,
        action=f"admin.user_{payload.status}",
        target_collection="users",
        target_id=uid,
    )
    return {"success": True, "data": {"uid": uid, "status": payload.status}}


@router.get("/reports")
def list_reports_admin(
    _admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, object]:
    db = get_firestore_client()
    rows: list[dict[str, object]] = []
    for col in ("lost_reports", "found_reports"):
        for snap in db.collection(col).limit(100).stream():
            d = snap.to_dict() or {}
            rows.append(
                {
                    "id": snap.id,
                    "title": d.get("title", ""),
                    "type": d.get("type", "lost"),
                    "category": d.get("category", "other"),
                    "reporterDisplayName": d.get("reporter_display_name", "Member"),
                    "status": d.get("status", "open"),
                    "riskScore": d.get("risk_score", 0.04),
                    "createdAt": d.get("created_at", ""),
                }
            )
    rows.sort(key=lambda r: str(r.get("createdAt", "")), reverse=True)
    return {"success": True, "data": rows}


@router.patch("/reports/{report_id}/moderate")
def moderate_report_admin(
    report_id: str,
    payload: ModerateReportRequest,
    admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, object]:
    db = get_firestore_client()
    for col in ("lost_reports", "found_reports"):
        ref = db.collection(col).document(report_id)
        if ref.get().exists:
            ref.set({"status": payload.status, "updated_at": _utc_now_iso()}, merge=True)
            write_audit_log(
                actor_uid=admin.uid,
                action="admin.report_moderated",
                target_collection=col,
                target_id=report_id,
                metadata={"status": payload.status, "note": payload.note},
            )
            return {"success": True, "data": {"id": report_id, "status": payload.status}}
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail={"code": "REPORT_NOT_FOUND", "message": "Report not found."},
    )


@router.get("/disputes")
def list_disputes_admin(
    _admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, object]:
    db = get_firestore_client()
    items = [{**(d.to_dict() or {}), "id": d.id} for d in db.collection("disputes").limit(100).stream()]
    return {"success": True, "data": items}


@router.post("/disputes/{dispute_id}/resolve")
def resolve_dispute_admin(
    dispute_id: str,
    payload: ResolveDisputeRequest,
    admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, object]:
    db = get_firestore_client()
    ref = db.collection("disputes").document(dispute_id)
    if not ref.get().exists:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "DISPUTE_NOT_FOUND", "message": "Dispute not found."},
        )
    ref.set(
        {
            "status": payload.resolution,
            "resolution_note": payload.note,
            "resolved_by": admin.uid,
            "updated_at": _utc_now_iso(),
        },
        merge=True,
    )
    write_audit_log(
        actor_uid=admin.uid,
        action="admin.dispute_resolved",
        target_collection="disputes",
        target_id=dispute_id,
        metadata={"resolution": payload.resolution},
    )
    return {"success": True, "data": {"id": dispute_id, "status": payload.resolution}}


@router.get("/audit-logs")
def list_audit_logs_admin(
    _admin: AuthenticatedUser = Depends(require_admin),
) -> dict[str, object]:
    db = get_firestore_client()
    docs = db.collection("audit_logs").limit(100).stream()
    items = [{**(d.to_dict() or {}), "id": d.id} for d in docs]
    return {"success": True, "data": items}
