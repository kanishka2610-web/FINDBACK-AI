"""Notification APIs mounted at /api/notifications."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field

from app.core.security import AuthenticatedUser, get_current_user
from app.services.notification_service import NotificationService

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


class RegisterDeviceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(..., min_length=20, max_length=512)
    platform: Literal["web", "android", "ios"] = "web"


@router.get("")
def get_notifications(
    limit: int = Query(default=50, ge=1, le=100),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = NotificationService()
    data = svc.list_for_user(current_user.uid, limit=limit)
    return {"success": True, "data": data}


@router.patch("/{notification_id}/read")
def mark_notification_read(
    notification_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = NotificationService()
    updated = svc.mark_read(notification_id, current_user.uid)
    return {"success": True, "data": updated.model_dump()}


@router.post("/read-all")
def mark_all_notifications_read(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = NotificationService()
    res = svc.mark_all_read(current_user.uid)
    return {"success": True, "data": res}


@router.post("/register-device")
def register_device_token(
    payload: RegisterDeviceRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = NotificationService()
    res = svc.register_device(current_user.uid, payload.token, payload.platform)
    return {"success": True, "data": res}
