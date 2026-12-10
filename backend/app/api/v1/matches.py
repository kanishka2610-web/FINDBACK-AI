"""Matching engine API routes mounted at /api/matches."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.rate_limit import rate_limit_dependency
from app.core.security import AuthenticatedUser, get_current_user
from app.services.matching_service import MatchingService
from app.services.report_service import get_report_by_id

router = APIRouter(prefix="/api/matches", tags=["Matching Engine"])


@router.post(
    "/run/{report_id}",
    dependencies=[Depends(rate_limit_dependency("matches_run", max_requests=30, window_seconds=60))],
)
def run_matching(
    report_id: str,
    min_score: float = Query(default=50.0, ge=0.0, le=100.0),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    report = get_report_by_id(report_id, requester=current_user)
    if not report.is_owner and current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "Only the report owner or admin can run matching."},
        )
    svc = MatchingService()
    matches = svc.run_matching_for_report(report_id, min_score=min_score)
    return {
        "success": True,
        "data": {
            "report_id": report_id,
            "count": len(matches),
            "matches": [m.model_dump() for m in matches],
        },
    }


@router.get("")
def list_matches(
    min_score: float = Query(default=50.0, ge=0.0, le=100.0),
    page: int = Query(default=1, ge=1, le=500),
    limit: int = Query(default=12, ge=1, le=50),
    include_reports: bool = Query(default=False),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = MatchingService()
    res = svc.list_matches_for_user(
        current_user,
        min_score=min_score,
        page=page,
        limit=limit,
        include_reports=include_reports,
    )
    return {"success": True, "data": res.model_dump()}


@router.get("/{match_id}")
def get_match(
    match_id: str,
    include_reports: bool = Query(default=False),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = MatchingService()
    record = svc.get_match(match_id, current_user, include_reports=include_reports)
    return {"success": True, "data": record.model_dump()}


@router.post("/{match_id}/accept")
def accept_match(
    match_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = MatchingService()
    updated = svc.update_match_status(match_id, "accepted", current_user)
    return {"success": True, "data": updated.model_dump()}


@router.post("/{match_id}/dismiss")
def dismiss_match(
    match_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = MatchingService()
    updated = svc.update_match_status(match_id, "dismissed", current_user)
    return {"success": True, "data": updated.model_dump()}
