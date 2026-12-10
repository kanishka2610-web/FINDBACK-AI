"""Bearer token verification, server-side RBAC, and session guards."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth as fb_auth

from app.core.firebase import get_firestore_client, verify_firebase_id_token

UserRole = Literal["user", "admin"]

_bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedUser:
    """Verified user identity resolved from Firebase ID token + Firestore."""

    uid: str
    email: str
    email_verified: bool
    role: UserRole
    full_name: str
    photo_url: str


def _resolve_server_role(uid: str, decoded_claims: dict[str, object]) -> UserRole:
    """Resolve user role strictly from Firebase custom claims or server Firestore doc."""
    if decoded_claims.get("role") == "admin":
        return "admin"

    try:
        db = get_firestore_client()
        snap = db.collection("users").document(uid).get()
        if snap.exists:
            data = snap.to_dict() or {}
            if data.get("role") == "admin":
                return "admin"
    except RuntimeError:
        pass
    return "user"


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
) -> AuthenticatedUser:
    """Validate Firebase Bearer JWT and reject missing, expired, or revoked sessions."""
    if creds is None or creds.scheme.lower() != "bearer" or not creds.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHORIZED", "message": "Missing bearer authentication token."},
        )

    token = creds.credentials.strip()
    try:
        decoded = verify_firebase_id_token(token)
    except fb_auth.ExpiredIdTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "SESSION_EXPIRED", "message": "Firebase session expired. Please re-authenticate."},
        ) from exc
    except fb_auth.RevokedIdTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "SESSION_REVOKED", "message": "Firebase session has been revoked."},
        ) from exc
    except fb_auth.InvalidIdTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_TOKEN", "message": "Invalid Firebase authentication token."},
        ) from exc
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "AUTH_UNAVAILABLE", "message": str(exc)},
        ) from exc

    uid = str(decoded.get("uid") or decoded.get("sub") or "")
    if not uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_TOKEN", "message": "Token missing subject UID."},
        )

    role = _resolve_server_role(uid, decoded)
    return AuthenticatedUser(
        uid=uid,
        email=str(decoded.get("email") or ""),
        email_verified=bool(decoded.get("email_verified", False)),
        role=role,
        full_name=str(decoded.get("name") or ""),
        photo_url=str(decoded.get("picture") or ""),
    )


def require_admin(current_user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
    """Enforce admin RBAC using server-verified role."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "Administrator privileges required."},
        )
    return current_user
