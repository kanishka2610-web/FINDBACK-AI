"""Firebase Cloud Messaging (FCM) and Firestore in-app notification service."""

from __future__ import annotations

import hashlib
import logging
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import HTTPException, status
from firebase_admin import exceptions as fb_exceptions
from firebase_admin import messaging
from pydantic import BaseModel

from app.core.firebase import get_firestore_client, is_firebase_admin_ready, send_fcm_push
from app.services.user_service import register_fcm_token, write_audit_log
from app.utils.firestore_queries import stream_where_eq
from app.utils.privacy import sanitize_public_text

logger = logging.getLogger(__name__)

NOTIFICATIONS_COLLECTION = "notifications"
USERS_COLLECTION = "users"

NotificationEventType = Literal[
    "potential_match_discovered",
    "strong_potential_match_found",
    "match_accepted",
    "verification_requested",
    "verification_submitted",
    "verification_decided",
    "handover_scheduled",
    "recovery_confirmed",
]


class NotificationRecord(BaseModel):
    id: str
    recipient_uid: str
    event_type: NotificationEventType
    title: str
    body: str
    deep_link: str
    dedup_key: str
    read: bool = False
    push_sent: bool = False
    created_at: str


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _preference_key_for_event(event_type: NotificationEventType) -> str:
    if event_type in ("potential_match_discovered", "strong_potential_match_found", "match_accepted"):
        return "match_alerts"
    if event_type in ("verification_requested", "verification_submitted", "verification_decided"):
        return "verification_alerts"
    return "recovery_alerts"


class NotificationService:
    """Manages FCM device tokens, preference checks, deduplicated history, and push delivery."""

    def register_device(self, uid: str, token: str, platform: str = "web") -> dict[str, object]:
        token_id = register_fcm_token(uid, token, platform)
        write_audit_log(
            actor_uid=uid,
            action="notification.device_registered",
            target_collection=USERS_COLLECTION,
            target_id=uid,
            metadata={"platform": platform, "token_id": token_id},
        )
        return {"token_id": token_id, "platform": platform, "registered": True}

    def _get_user_prefs(self, uid: str) -> dict[str, bool]:
        db = get_firestore_client()
        snap = db.collection(USERS_COLLECTION).document(uid).get()
        if not snap.exists:
            return {
                "push_enabled": True,
                "match_alerts": True,
                "verification_alerts": True,
                "recovery_alerts": True,
            }
        data = snap.to_dict() or {}
        prefs = data.get("notification_preferences") or {}
        return {
            "push_enabled": bool(prefs.get("push_enabled", True)),
            "match_alerts": bool(prefs.get("match_alerts", True)),
            "verification_alerts": bool(prefs.get("verification_alerts", True)),
            "recovery_alerts": bool(prefs.get("recovery_alerts", True)),
        }

    def _dispatch_fcm_to_user(
        self,
        uid: str,
        *,
        title: str,
        body: str,
        deep_link: str,
    ) -> bool:
        if not is_firebase_admin_ready():
            return False

        db = get_firestore_client()
        tokens_col = db.collection(USERS_COLLECTION).document(uid).collection("fcm_tokens")
        sent_any = False

        for snap in tokens_col.stream():
            token_data = snap.to_dict() or {}
            token_val = str(token_data.get("token") or "")
            if not token_val:
                continue
            try:
                send_fcm_push(
                    token=token_val,
                    title=title,
                    body=body,
                    data={"url": deep_link},
                )
                sent_any = True
            except (messaging.UnregisteredError, fb_exceptions.InvalidArgumentError) as exc:
                logger.info("Pruning invalid/unregistered FCM token %s for %s: %s", snap.id, uid, exc)
                tokens_col.document(snap.id).delete()
            except Exception as exc:  # noqa: BLE001
                logger.warning("FCM push failed for %s (token %s): %s", uid, snap.id, exc)

        return sent_any

    def notify(
        self,
        *,
        recipient_uid: str,
        event_type: NotificationEventType,
        title: str,
        body: str,
        deep_link: str,
        dedup_key: str,
    ) -> NotificationRecord | None:
        """
        Persist deduplicated in-app notification and dispatch FCM push when enabled.
        Never exposes private clues or contact PII in notification text.
        """
        prefs = self._get_user_prefs(recipient_uid)
        event_pref_key = _preference_key_for_event(event_type)
        if not prefs.get(event_pref_key, True):
            logger.info("User %s opted out of %s notifications.", recipient_uid, event_pref_key)
            return None

        db = get_firestore_client()
        doc_id = hashlib.sha256(f"{recipient_uid}:{event_type}:{dedup_key}".encode("utf-8")).hexdigest()[:24]
        doc_ref = db.collection(NOTIFICATIONS_COLLECTION).document(doc_id)
        if doc_ref.get().exists:
            return None

        safe_title = sanitize_public_text(title)[:140]
        safe_body = sanitize_public_text(body)[:400]

        push_sent = False
        if prefs.get("push_enabled", True):
            push_sent = self._dispatch_fcm_to_user(
                recipient_uid,
                title=safe_title,
                body=safe_body,
                deep_link=deep_link,
            )

        record = NotificationRecord(
            id=doc_id,
            recipient_uid=recipient_uid,
            event_type=event_type,
            title=safe_title,
            body=safe_body,
            deep_link=deep_link,
            dedup_key=dedup_key,
            read=False,
            push_sent=push_sent,
            created_at=_utc_now_iso(),
        )
        doc_ref.set(record.model_dump())
        return record

    def list_for_user(self, uid: str, *, limit: int = 50) -> dict[str, Any]:
        db = get_firestore_client()
        records: list[NotificationRecord] = []
        for snap in stream_where_eq(db, NOTIFICATIONS_COLLECTION, "recipient_uid", uid):
            data = snap.to_dict() or {}
            # Normalize legacy/agent records seamlessly
            ev = data.get("event_type") or data.get("type") or "potential_match_discovered"
            if ev == "match_found":
                ev = "potential_match_discovered"
            elif ev == "verification_update":
                ev = "verification_requested"
            elif ev == "recovery_update":
                ev = "recovery_confirmed"
            records.append(
                NotificationRecord(
                    id=snap.id,
                    recipient_uid=uid,
                    event_type=ev,
                    title=str(data.get("title") or ""),
                    body=str(data.get("body") or ""),
                    deep_link=str(data.get("deep_link") or data.get("related_path") or "/notifications"),
                    dedup_key=str(data.get("dedup_key") or snap.id),
                    read=bool(data.get("read", False)),
                    push_sent=bool(data.get("push_sent", False)),
                    created_at=str(data.get("created_at") or ""),
                )
            )

        records.sort(key=lambda r: r.created_at, reverse=True)
        sliced = records[:limit]
        unread_count = sum(1 for r in records if not r.read)
        return {
            "unread_count": unread_count,
            "items": [r.model_dump() for r in sliced],
        }

    def mark_read(self, notification_id: str, uid: str) -> NotificationRecord:
        db = get_firestore_client()
        doc_ref = db.collection(NOTIFICATIONS_COLLECTION).document(notification_id)
        snap = doc_ref.get()
        if not snap.exists:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "NOTIFICATION_NOT_FOUND", "message": "Notification not found."},
            )
        data = snap.to_dict() or {}
        if data.get("recipient_uid") != uid:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Not authorized to modify this notification."},
            )
        doc_ref.set({"read": True}, merge=True)
        updated = {**data, "read": True, "id": notification_id}
        raw_ev = updated.get("event_type") or updated.get("type") or "potential_match_discovered"
        if raw_ev == "match_found":
            raw_ev = "potential_match_discovered"
        return NotificationRecord.model_validate(
            {
                "id": notification_id,
                "recipient_uid": uid,
                "event_type": str(raw_ev),
                "title": str(updated.get("title") or ""),
                "body": str(updated.get("body") or ""),
                "deep_link": str(updated.get("deep_link") or updated.get("related_path") or "/notifications"),
                "dedup_key": str(updated.get("dedup_key") or notification_id),
                "read": True,
                "push_sent": bool(updated.get("push_sent", False)),
                "created_at": str(updated.get("created_at") or ""),
            }
        )

    def mark_all_read(self, uid: str) -> dict[str, int]:
        db = get_firestore_client()
        updated_count = 0
        for snap in stream_where_eq(db, NOTIFICATIONS_COLLECTION, "recipient_uid", uid):
            data = snap.to_dict() or {}
            if not data.get("read"):
                db.collection(NOTIFICATIONS_COLLECTION).document(snap.id).set(
                    {"read": True}, merge=True
                )
                updated_count += 1
        return {"updated_count": updated_count}
