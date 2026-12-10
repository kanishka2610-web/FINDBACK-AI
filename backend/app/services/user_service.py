"""Firestore user profile management, FCM token storage, and audit logging."""

from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from typing import Any

from firebase_admin import auth as fb_auth

from app.core.firebase import get_firestore_client
from app.core.security import AuthenticatedUser
from app.schemas.user import (
    NotificationPreferences,
    PrivacySettings,
    SessionSyncRequest,
    UserDocument,
    UserProfileUpdateRequest,
    UserRole,
)

USERS_COLLECTION = "users"
AUDIT_LOGS_COLLECTION = "audit_logs"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def write_audit_log(
    actor_uid: str,
    action: str,
    target_collection: str,
    target_id: str,
    metadata: dict[str, Any] | None = None,
) -> None:
    """Append an immutable entry to Firestore `audit_logs`."""
    db = get_firestore_client()
    db.collection(AUDIT_LOGS_COLLECTION).add(
        {
            "actor_uid": actor_uid,
            "action": action,
            "target_collection": target_collection,
            "target_id": target_id,
            "metadata": metadata or {},
            "created_at": _utc_now_iso(),
        }
    )


def upsert_user_session(
    auth_user: AuthenticatedUser,
    payload: SessionSyncRequest | None = None,
) -> UserDocument:
    """Create or fetch `users/{uid}` without ever elevating role from client input."""
    db = get_firestore_client()
    doc_ref = db.collection(USERS_COLLECTION).document(auth_user.uid)
    snap = doc_ref.get()
    now_iso = _utc_now_iso()

    if snap.exists:
        existing = snap.to_dict() or {}
        # Server role takes precedence from verified custom claim or stored doc
        server_role: UserRole = (
            "admin" if auth_user.role == "admin" or existing.get("role") == "admin" else "user"
        )
        updates: dict[str, Any] = {"last_login_at": now_iso}
        if auth_user.email and existing.get("email") != auth_user.email:
            updates["email"] = auth_user.email
        if payload and payload.full_name and not existing.get("full_name"):
            updates["full_name"] = payload.full_name.strip()
        if payload and payload.photo_url and not existing.get("photo_url"):
            updates["photo_url"] = payload.photo_url.strip()

        doc_ref.set(updates, merge=True)
        merged = {**existing, **updates, "uid": auth_user.uid, "role": server_role}
        return UserDocument.model_validate(merged)

    full_name = (
        (payload.full_name if payload and payload.full_name else None)
        or auth_user.full_name
        or (auth_user.email.split("@")[0] if auth_user.email else "FindBack Member")
    )
    photo_url = (payload.photo_url if payload and payload.photo_url else None) or auth_user.photo_url

    new_doc = UserDocument(
        uid=auth_user.uid,
        full_name=full_name.strip(),
        email=auth_user.email,
        photo_url=photo_url,
        role=auth_user.role,  # Always 'user' unless Firebase custom claim is 'admin'
        created_at=now_iso,
        notification_preferences=NotificationPreferences(),
        privacy_settings=PrivacySettings(),
    )
    doc_ref.set(new_doc.model_dump())
    write_audit_log(
        actor_uid=auth_user.uid,
        action="user.registered",
        target_collection=USERS_COLLECTION,
        target_id=auth_user.uid,
    )
    return new_doc


def get_user_profile(uid: str) -> UserDocument | None:
    db = get_firestore_client()
    snap = db.collection(USERS_COLLECTION).document(uid).get()
    if not snap.exists:
        return None
    data = snap.to_dict() or {}
    return UserDocument.model_validate({**data, "uid": uid})


def update_user_profile(uid: str, patch: UserProfileUpdateRequest) -> UserDocument:
    """Update allowed profile fields; never allows modifying `role` or `uid`."""
    db = get_firestore_client()
    doc_ref = db.collection(USERS_COLLECTION).document(uid)
    updates = patch.model_dump(exclude_none=True)
    if updates:
        updates["updated_at"] = _utc_now_iso()
        doc_ref.set(updates, merge=True)
        write_audit_log(
            actor_uid=uid,
            action="user.profile_updated",
            target_collection=USERS_COLLECTION,
            target_id=uid,
            metadata={"fields": list(updates.keys())},
        )
    snap = doc_ref.get()
    data = snap.to_dict() or {}
    return UserDocument.model_validate({**data, "uid": uid})


def register_fcm_token(uid: str, token: str, platform: str) -> str:
    """Store hashed FCM device token under `users/{uid}/fcm_tokens`."""
    db = get_firestore_client()
    token_id = hashlib.sha256(token.encode("utf-8")).hexdigest()[:24]
    db.collection(USERS_COLLECTION).document(uid).collection("fcm_tokens").document(
        token_id
    ).set(
        {
            "token": token,
            "platform": platform,
            "updated_at": _utc_now_iso(),
        },
        merge=True,
    )
    return token_id


def set_user_role_by_admin(admin_uid: str, target_uid: str, role: UserRole) -> UserDocument:
    """Admin-only operation updating both Firebase custom claims and Firestore role."""
    db = get_firestore_client()
    fb_auth.set_custom_user_claims(target_uid, {"role": role})
    doc_ref = db.collection(USERS_COLLECTION).document(target_uid)
    doc_ref.set({"role": role, "updated_at": _utc_now_iso()}, merge=True)
    write_audit_log(
        actor_uid=admin_uid,
        action="admin.role_updated",
        target_collection=USERS_COLLECTION,
        target_id=target_uid,
        metadata={"new_role": role},
    )
    snap = doc_ref.get()
    data = snap.to_dict() or {}
    return UserDocument.model_validate({**data, "uid": target_uid})
