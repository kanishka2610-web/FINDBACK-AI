"""Authentication session, user profile, and FCM token endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.rate_limit import rate_limit_dependency
from app.core.security import AuthenticatedUser, get_current_user
from app.schemas.user import (
    FcmTokenRegistrationRequest,
    SessionSyncRequest,
    UserDocument,
    UserProfileUpdateRequest,
)
from app.services.user_service import (
    get_user_profile,
    register_fcm_token,
    update_user_profile,
    upsert_user_session,
    write_audit_log,
)

router = APIRouter(tags=["Authentication & Users"])


@router.post(
    "/auth/session",
    dependencies=[Depends(rate_limit_dependency("auth_session", max_requests=30, window_seconds=60))],
)
def sync_session(
    payload: SessionSyncRequest | None = None,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    """Verify Firebase ID token and create/fetch the Firestore `users` document."""
    profile: UserDocument = upsert_user_session(current_user, payload)
    return {"success": True, "data": profile.model_dump()}


@router.get("/users/me")
def read_current_user_profile(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    profile = get_user_profile(current_user.uid)
    if profile is None:
        profile = upsert_user_session(current_user)
    return {"success": True, "data": profile.model_dump()}


@router.patch("/users/me")
def patch_current_user_profile(
    payload: UserProfileUpdateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    """Update allowed user profile fields. Role updates are rejected at schema level."""
    updated = update_user_profile(current_user.uid, payload)
    return {"success": True, "data": updated.model_dump()}


@router.post("/users/me/fcm-token")
def register_device_fcm_token(
    payload: FcmTokenRegistrationRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    token_id = register_fcm_token(current_user.uid, payload.token, payload.platform)
    return {"success": True, "data": {"tokenId": token_id, "registered": True}}


@router.delete("/users/me")
def deactivate_current_user(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    profile = get_user_profile(current_user.uid)
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "User profile not found."},
        )
    write_audit_log(
        actor_uid=current_user.uid,
        action="user.deactivation_requested",
        target_collection="users",
        target_id=current_user.uid,
    )
    return {"success": True, "data": {"deactivationRequested": True}}
