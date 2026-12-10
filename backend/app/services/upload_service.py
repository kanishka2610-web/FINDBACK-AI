"""Local backend image upload storage, validation, and Firestore metadata persistence."""

from __future__ import annotations

import io
import logging
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import HTTPException, status
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel

from app.core.config import get_settings
from app.core.firebase import get_firestore_client

logger = logging.getLogger(__name__)

UPLOADED_IMAGES_COLLECTION = "uploaded_images"

ALLOWED_IMAGE_CONTENT_TYPES: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

PIL_FORMAT_TO_MIME: dict[str, str] = {
    "JPEG": "image/jpeg",
    "PNG": "image/png",
    "WEBP": "image/webp",
}

MIME_TO_EXT: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

SAFE_UPLOAD_FILENAME_RE = re.compile(r"^[a-f0-9]{32}\.(jpg|png|webp)$")
LOCAL_UPLOAD_URL_RE = re.compile(
    r"^(?:https?://(?:localhost|127\.0\.0\.1|testserver)(?::\d+)?)?/api/v1/uploads/items/([a-f0-9]{32}\.(?:jpg|png|webp))(?:\?.*)?$"
)


class UploadedImageMetadata(BaseModel):
    """Metadata stored for each uploaded item photograph."""

    id: str
    uploader_uid: str
    report_type: Literal["lost", "found"]
    filename: str
    original_filename: str
    content_type: str
    size_bytes: int
    width: int
    height: int
    storage_backend: Literal["local", "firebase"] = "local"
    url: str
    created_at: str


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_items_upload_dir() -> Path:
    """Return resolved directory for locally stored report images."""
    settings = get_settings()
    target = Path(settings.local_upload_dir) / "items"
    target.mkdir(parents=True, exist_ok=True)
    return target


def validate_and_store_image(
    *,
    raw_bytes: bytes,
    content_type: str,
    original_filename: str,
    report_type: Literal["lost", "found"],
    uploader_uid: str,
    base_url: str,
) -> UploadedImageMetadata:
    """Validate image bytes, type, and size, write locally, and persist metadata in Firestore."""
    settings = get_settings()
    max_bytes = max(1, settings.max_upload_image_mb) * 1024 * 1024

    normalized_mime = content_type.split(";")[0].strip().lower()
    if normalized_mime not in ALLOWED_IMAGE_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "UNSUPPORTED_MEDIA_TYPE",
                "message": "Unsupported image type. Allowed formats: JPEG, PNG, WebP.",
            },
        )

    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "EMPTY_FILE", "message": "Uploaded image file is empty."},
        )

    if len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "FILE_TOO_LARGE",
                "message": f"Image exceeds the {settings.max_upload_image_mb} MB upload limit.",
            },
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img.verify()
        with Image.open(io.BytesIO(raw_bytes)) as img_meta:
            detected_format = (img_meta.format or "").upper()
            width, height = img_meta.size
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_IMAGE_FILE",
                "message": "Uploaded file is not a valid JPEG, PNG, or WebP image.",
            },
        ) from exc

    detected_mime = PIL_FORMAT_TO_MIME.get(detected_format)
    if detected_mime is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "UNSUPPORTED_IMAGE_FORMAT",
                "message": "Decoded image format must be JPEG, PNG, or WebP.",
            },
        )

    image_id = uuid.uuid4().hex
    ext = MIME_TO_EXT[detected_mime]
    stored_filename = f"{image_id}{ext}"
    safe_original = re.sub(r"[^a-zA-Z0-9._-]", "_", Path(original_filename or "photo").name)[:120]

    upload_dir = get_items_upload_dir()
    file_path = upload_dir / stored_filename
    file_path.write_bytes(raw_bytes)

    clean_base = base_url.rstrip("/")
    accessible_url = f"{clean_base}/api/v1/uploads/items/{stored_filename}"

    metadata = UploadedImageMetadata(
        id=image_id,
        uploader_uid=uploader_uid,
        report_type=report_type,
        filename=stored_filename,
        original_filename=safe_original,
        content_type=detected_mime,
        size_bytes=len(raw_bytes),
        width=width,
        height=height,
        storage_backend="local",
        url=accessible_url,
        created_at=_utc_now_iso(),
    )

    try:
        db = get_firestore_client()
        db.collection(UPLOADED_IMAGES_COLLECTION).document(image_id).set(metadata.model_dump())
    except RuntimeError:
        logger.debug("Firestore unavailable; saved local image %s without metadata doc.", stored_filename)

    return metadata


def resolve_local_upload_path(filename: str) -> tuple[Path, str]:
    """Safely resolve a stored upload filename to its local path and MIME type."""
    if not SAFE_UPLOAD_FILENAME_RE.fullmatch(filename):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_FILENAME", "message": "Invalid uploaded image filename."},
        )

    file_path = get_items_upload_dir() / filename
    if not file_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "IMAGE_NOT_FOUND", "message": "Uploaded image not found."},
        )

    ext = file_path.suffix.lower()
    mime = "image/jpeg" if ext == ".jpg" else ("image/png" if ext == ".png" else "image/webp")
    return file_path, mime


def read_local_upload_by_url(url: str) -> tuple[bytes, str] | None:
    """Read locally stored image bytes directly when URL points to local backend uploads."""
    match = LOCAL_UPLOAD_URL_RE.fullmatch(url.strip())
    if not match:
        return None
    filename = match.group(1)
    file_path = get_items_upload_dir() / filename
    if not file_path.is_file():
        return None
    ext = file_path.suffix.lower()
    mime = "image/jpeg" if ext == ".jpg" else ("image/png" if ext == ".png" else "image/webp")
    return file_path.read_bytes(), mime


def verify_image_ownership(
    image_urls: list[str],
    owner_uid: str,
    *,
    is_admin: bool = False,
) -> None:
    """Verify locally uploaded images attached to a report belong to the authenticated uploader."""
    if is_admin or not image_urls:
        return

    for url in image_urls:
        match = LOCAL_UPLOAD_URL_RE.fullmatch(url.strip())
        if not match:
            continue
        image_id = match.group(1).split(".", 1)[0]
        try:
            db = get_firestore_client()
            snap = db.collection(UPLOADED_IMAGES_COLLECTION).document(image_id).get()
        except RuntimeError:
            continue
        if snap.exists:
            data = snap.to_dict() or {}
            if data.get("uploader_uid") and data.get("uploader_uid") != owner_uid:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail={
                        "code": "IMAGE_OWNERSHIP_REQUIRED",
                        "message": "You can only attach images uploaded by your own account.",
                    },
                )
