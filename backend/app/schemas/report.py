"""Pydantic v2 schemas for Lost & Found item reports."""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ReportType = Literal["lost", "found"]

ItemCategory = Literal[
    "electronics",
    "mobile_phones",
    "wallets",
    "documents",
    "bags",
    "jewellery",
    "clothing",
    "keys",
    "accessories",
    "other",
]

ReportStatus = Literal[
    "open",
    "matching",
    "verification_pending",
    "verified",
    "recovered",
    "flagged",
    "archived",
]

ALLOWED_IMAGE_EXTENSIONS = (".jpg", ".jpeg", ".png", ".webp")


class LocationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    address_label: str = Field(..., min_length=2, max_length=200)


class PublicLocation(BaseModel):
    lat: float
    lng: float
    address_label: str
    fuzzy_radius_meters: int = 150


class PrivateClueInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(..., min_length=1, max_length=64)
    label: str = Field(..., min_length=2, max_length=120)
    value: str = Field(..., min_length=2, max_length=400)


class ReportCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=3, max_length=140)
    category: ItemCategory
    public_description: str = Field(..., min_length=10, max_length=2000)
    identifying_marks: str = Field(default="", max_length=500)
    event_timestamp: str = Field(..., min_length=10, max_length=64)
    location: LocationInput
    image_urls: list[str] = Field(default_factory=list, max_length=6)
    private_clues: list[PrivateClueInput] = Field(..., min_length=1, max_length=10)

    @field_validator("image_urls")
    @classmethod
    def validate_image_urls(cls, urls: list[str]) -> list[str]:
        for url in urls:
            cleaned = url.strip()
            if not cleaned:
                raise ValueError("Image URL cannot be empty.")
            if cleaned.startswith("data:image/"):
                raise ValueError("Inline base64 images are not allowed in reports; upload images via /api/v1/uploads/images first.")
            if re.match(
                r"^(?:https?://(?:localhost|127\.0\.0\.1|testserver)(?::\d+)?)?/api/v1/uploads/items/[a-f0-9]{32}\.(?:jpg|png|webp)(?:\?.*)?$",
                cleaned,
            ):
                continue
            if not (cleaned.startswith("https://") or cleaned.startswith("gs://")):
                raise ValueError("Image URLs must use local uploads, HTTPS Firebase Storage, or gs:// paths.")
            lower = cleaned.split("?")[0].lower()
            if "firebasestorage.googleapis.com" not in cleaned and not lower.endswith(ALLOWED_IMAGE_EXTENSIONS):
                raise ValueError("Image URL must point to a valid JPEG, PNG, or WebP file.")
        return urls


class ReportUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=3, max_length=140)
    category: ItemCategory | None = None
    public_description: str | None = Field(default=None, min_length=10, max_length=2000)
    identifying_marks: str | None = Field(default=None, max_length=500)
    event_timestamp: str | None = Field(default=None, min_length=10, max_length=64)
    location: LocationInput | None = None
    status: ReportStatus | None = None


class PublicReportResponse(BaseModel):
    id: str
    type: ReportType
    reporter_id: str
    reporter_display_name: str
    title: str
    category: ItemCategory
    public_description: str
    identifying_marks: str
    event_timestamp: str
    location: PublicLocation
    image_urls: list[str]
    status: ReportStatus
    has_private_clues: bool
    is_owner: bool = False
    private_clues: list[PrivateClueInput] | None = None
    created_at: str
    updated_at: str


class PaginatedReportsResponse(BaseModel):
    items: list[PublicReportResponse]
    page: int
    limit: int
    total: int
    total_pages: int
