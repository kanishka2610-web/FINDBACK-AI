"""User profile, session sync, and FCM token schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

UserRole = Literal["user", "admin"]


class NotificationPreferences(BaseModel):
    model_config = ConfigDict(extra="forbid")

    push_enabled: bool = True
    email_digest: bool = True
    match_alerts: bool = True
    verification_alerts: bool = True
    recovery_alerts: bool = True


class PrivacySettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fuzzy_public_location: bool = True
    hide_phone_until_verified: bool = True
    show_profile_badges: bool = True


class SessionSyncRequest(BaseModel):
    """Optional profile hints during initial registration. Never accepts role or password."""

    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    photo_url: str | None = Field(default=None, max_length=512)


class UserProfileUpdateRequest(BaseModel):
    """Strict self-update payload. Explicitly forbids role/uid/password tampering."""

    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    photo_url: str | None = Field(default=None, max_length=512)
    phone: str | None = Field(default=None, max_length=32)
    preferred_safe_area: str | None = Field(default=None, max_length=160)
    onboarding_completed: bool | None = None
    notification_preferences: NotificationPreferences | None = None
    privacy_settings: PrivacySettings | None = None


class FcmTokenRegistrationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(..., min_length=20, max_length=512)
    platform: Literal["web", "android", "ios"] = "web"


class AdminRoleUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: UserRole


class UserDocument(BaseModel):
    """Canonical Firestore `users` document schema (never contains password hashes)."""

    uid: str
    full_name: str
    email: EmailStr | str
    photo_url: str = ""
    role: UserRole = "user"
    status: Literal["active", "suspended"] = "active"
    phone: str = ""
    preferred_safe_area: str = ""
    onboarding_completed: bool = False
    trust_score: int = 90
    created_at: str
    notification_preferences: NotificationPreferences = Field(
        default_factory=NotificationPreferences
    )
    privacy_settings: PrivacySettings = Field(default_factory=PrivacySettings)
