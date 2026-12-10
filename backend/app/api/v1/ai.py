"""AI analysis and similarity inspection endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.rate_limit import rate_limit_dependency
from app.core.security import AuthenticatedUser, get_current_user
from app.services.ai_pipeline import enrich_report_async
from app.services.gemini_service import GeminiService
from app.services.report_service import get_report_by_id

router = APIRouter(prefix="/api/ai", tags=["AI Intelligence"])


class ImageAnalysisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    image_source: str = Field(..., min_length=5, max_length=14_000_000)
    mime_type: str = Field(default="image/jpeg")


@router.post(
    "/analyze-image",
    dependencies=[Depends(rate_limit_dependency("ai_analyze", max_requests=15, window_seconds=60))],
)
async def analyze_image_endpoint(
    payload: ImageAnalysisRequest,
    _current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    gemini = GeminiService()
    try:
        result = await gemini.analyze_item_image(payload.image_source, payload.mime_type)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "INVALID_IMAGE", "message": str(exc)},
        ) from exc
    return {"success": True, "data": result.model_dump()}


@router.post(
    "/enrich-report/{report_id}",
    dependencies=[Depends(rate_limit_dependency("ai_enrich", max_requests=15, window_seconds=60))],
)
async def enrich_report_endpoint(
    report_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    report = get_report_by_id(report_id, requester=current_user)
    if not report.is_owner and current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "Only report owners or admins can trigger enrichment."},
        )
    enrichment = await enrich_report_async(report)
    return {"success": True, "data": enrichment.model_dump()}
