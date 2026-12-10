"""Firebase Admin SDK initialization and managed service helpers (backend-only)."""

from __future__ import annotations

import base64
import binascii
import json
import logging
from pathlib import Path
from typing import Any

import firebase_admin
from firebase_admin import auth as fb_auth
from firebase_admin import credentials, firestore, messaging, storage

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_firebase_app: firebase_admin.App | None = None


def init_firebase_admin() -> firebase_admin.App | None:
    """Initialize Firebase Admin SDK once from environment credentials."""
    global _firebase_app
    if _firebase_app is not None:
        return _firebase_app

    if firebase_admin._apps:
        _firebase_app = firebase_admin.get_app()
        return _firebase_app

    settings = get_settings()
    options: dict[str, Any] = {}
    if settings.firebase_project_id:
        options["projectId"] = settings.firebase_project_id
    if settings.firebase_storage_bucket:
        options["storageBucket"] = settings.firebase_storage_bucket

    cred: credentials.Base | None = None

    if settings.firebase_service_account_json:
        raw_sa = settings.firebase_service_account_json.strip()
        if (raw_sa.startswith("'") and raw_sa.endswith("'")) or (
            raw_sa.startswith('"') and raw_sa.endswith('"')
        ):
            raw_sa = raw_sa[1:-1].strip()
        if not raw_sa.startswith("{"):
            try:
                raw_sa = base64.b64decode(raw_sa).decode("utf-8").strip()
            except (binascii.Error, UnicodeDecodeError):
                pass
        info = json.loads(raw_sa)
        if isinstance(info, dict) and isinstance(info.get("private_key"), str):
            info["private_key"] = info["private_key"].replace("\\n", "\n")
        cred = credentials.Certificate(info)
    elif settings.firebase_service_account_path:
        cred_path = Path(settings.firebase_service_account_path)
        if cred_path.exists():
            cred = credentials.Certificate(str(cred_path))
        else:
            logger.warning("Firebase service account file not found at configured path; skipping file init.")

    if cred is not None:
        _firebase_app = firebase_admin.initialize_app(cred, options or None)
        logger.info("Initialized Firebase Admin SDK with explicit service account.")
        return _firebase_app

    if settings.firebase_project_id:
        _firebase_app = firebase_admin.initialize_app(
            credentials.ApplicationDefault(),
            options or None,
        )
        logger.info("Initialized Firebase Admin SDK with Application Default Credentials.")
        return _firebase_app

    logger.warning(
        "Firebase Admin credentials not configured; Firebase calls require credentials."
    )
    return None


def is_firebase_admin_ready() -> bool:
    """Return True if a Firebase Admin app instance is initialized."""
    return _firebase_app is not None or bool(firebase_admin._apps)


def get_firestore_client() -> Any:
    """Return Cloud Firestore client backed by Firebase Admin SDK."""
    if not is_firebase_admin_ready():
        init_firebase_admin()
    if not is_firebase_admin_ready():
        raise RuntimeError("Firebase Admin SDK is not initialized.")
    return firestore.client()


def get_storage_bucket() -> Any:
    """Return configured Firebase Storage bucket."""
    if not is_firebase_admin_ready():
        init_firebase_admin()
    if not is_firebase_admin_ready():
        raise RuntimeError("Firebase Admin SDK is not initialized.")
    return storage.bucket()


def verify_firebase_id_token(id_token: str) -> dict[str, Any]:
    """Verify Firebase ID token signature, expiry, and revocation status."""
    if not is_firebase_admin_ready():
        init_firebase_admin()
    if not is_firebase_admin_ready():
        raise RuntimeError("Firebase Admin SDK is not initialized.")
    return dict(fb_auth.verify_id_token(id_token, check_revoked=True))


def send_fcm_push(token: str, title: str, body: str, data: dict[str, str] | None = None) -> str:
    """Dispatch a Firebase Cloud Messaging push notification to a registered token."""
    if not is_firebase_admin_ready():
        init_firebase_admin()
    if not is_firebase_admin_ready():
        raise RuntimeError("Firebase Admin SDK is not initialized.")

    message = messaging.Message(
        notification=messaging.Notification(title=title, body=body),
        data=data or {},
        token=token,
    )
    return str(messaging.send(message))
