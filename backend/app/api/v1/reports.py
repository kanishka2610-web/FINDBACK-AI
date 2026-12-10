"""Lost & Found report endpoints mounted at /api/reports."""

from __future__ import annotations

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.rate_limit import rate_limit_dependency
from app.core.security import AuthenticatedUser, get_current_user
from app.schemas.report import (
    ItemCategory,
    PublicReportResponse,
    ReportCreateRequest,
    ReportStatus,
    ReportType,
    ReportUpdateRequest,
)
from app.services import report_service
from app.services.ai_pipeline import enrich_report_async
from app.services.matching_service import MatchingService

router = APIRouter(prefix="/api/reports", tags=["Reports"])

_optional_bearer = HTTPBearer(auto_error=False)


def get_optional_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_optional_bearer),
) -> AuthenticatedUser | None:
    if creds is None or not creds.credentials:
        return None
    try:
        return get_current_user(creds)
    except Exception:
        return None


async def _analyze_and_match_background(created_report: PublicReportResponse) -> None:
    try:
        await enrich_report_async(created_report)
    finally:
        try:
            MatchingService().run_matching_for_report(created_report.id)
        except Exception:
            pass


@router.post(
    "/lost",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("create_report", max_requests=20, window_seconds=60))],
)
def create_lost_report(
    payload: ReportCreateRequest,
    background_tasks: BackgroundTasks,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    created = report_service.create_report("lost", payload, current_user)
    background_tasks.add_task(_analyze_and_match_background, created)
    return {"success": True, "data": created.model_dump()}


@router.post(
    "/found",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("create_report", max_requests=20, window_seconds=60))],
)
def create_found_report(
    payload: ReportCreateRequest,
    background_tasks: BackgroundTasks,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    created = report_service.create_report("found", payload, current_user)
    background_tasks.add_task(_analyze_and_match_background, created)
    return {"success": True, "data": created.model_dump()}


@router.get("/stats")
def get_public_report_stats() -> dict[str, object]:
    """Return aggregated public lost, found, and recovered counts cleanly."""
    return {"success": True, "data": report_service.get_public_stats()}


@router.get("")
def list_reports(
    type: ReportType | None = Query(default=None),
    category: ItemCategory | None = Query(default=None),
    search: str | None = Query(default=None, max_length=120),
    location: str | None = Query(default=None, max_length=120),
    date_from: str | None = Query(default=None, max_length=32),
    date_to: str | None = Query(default=None, max_length=32),
    status_filter: ReportStatus | None = Query(default=None, alias="status"),
    mine: bool = Query(default=False),
    page: int = Query(default=1, ge=1, le=500),
    limit: int = Query(default=12, ge=1, le=50),
    requester: AuthenticatedUser | None = Depends(get_optional_user),
) -> dict[str, object]:
    if mine and requester is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHORIZED", "message": "Authentication required to filter your own reports."},
        )
    reporter_filter = requester.uid if (mine and requester is not None) else None
    result = report_service.list_reports(
        report_type=type,
        category=category,
        search=search,
        location_query=location,
        date_from=date_from,
        date_to=date_to,
        report_status=status_filter,
        reporter_id=reporter_filter,
        page=page,
        limit=limit,
        requester=requester,
    )
    return {"success": True, "data": result.model_dump()}


@router.get("/{report_id}")
def get_report(
    report_id: str,
    requester: AuthenticatedUser | None = Depends(get_optional_user),
) -> dict[str, object]:
    report = report_service.get_report_by_id(report_id, requester=requester)
    return {"success": True, "data": report.model_dump()}


@router.patch(
    "/{report_id}",
    dependencies=[Depends(rate_limit_dependency("update_report", max_requests=30, window_seconds=60))],
)
def patch_report(
    report_id: str,
    payload: ReportUpdateRequest,
    background_tasks: BackgroundTasks,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    updated = report_service.update_report(report_id, payload, current_user)
    background_tasks.add_task(_analyze_and_match_background, updated)
    return {"success": True, "data": updated.model_dump()}


@router.delete(
    "/{report_id}",
    dependencies=[Depends(rate_limit_dependency("delete_report", max_requests=20, window_seconds=60))],
)
def delete_report(
    report_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    result = report_service.delete_report(report_id, current_user)
    return {"success": True, "data": result}
