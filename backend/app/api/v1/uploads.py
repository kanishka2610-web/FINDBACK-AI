"""Authenticated local image upload and public read endpoints."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile, status
from fastapi.responses import FileResponse

from app.core.rate_limit import rate_limit_dependency
from app.core.security import AuthenticatedUser, get_current_user
from app.services.upload_service import resolve_local_upload_path, validate_and_store_image

router = APIRouter(prefix="/uploads", tags=["Uploads"])


@router.post(
    "/images",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("upload_images", max_requests=20, window_seconds=60))],
)
async def upload_item_image(
    request: Request,
    file: UploadFile = File(...),
    report_type: Literal["lost", "found"] = Form("lost"),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    """Validate and store an item photo on local backend storage with Firestore metadata."""
    raw_bytes = await file.read()
    base_url = str(request.base_url)
    if request.headers.get("x-forwarded-proto") == "https" and base_url.startswith("http://"):
        base_url = "https://" + base_url[len("http://") :]
    metadata = validate_and_store_image(
        raw_bytes=raw_bytes,
        content_type=file.content_type or "application/octet-stream",
        original_filename=file.filename or "upload.jpg",
        report_type=report_type,
        uploader_uid=current_user.uid,
        base_url=base_url,
    )
    return {"success": True, "data": metadata.model_dump()}


@router.get("/items/{filename}")
def serve_uploaded_item_image(filename: str) -> FileResponse:
    """Serve a locally stored item photo for authorized frontend display."""
    file_path, media_type = resolve_local_upload_path(filename)
    return FileResponse(
        path=file_path,
        media_type=media_type,
        headers={
            "Cache-Control": "public, max-age=86400",
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": "inline",
        },
    )
