"""Ownership verification endpoints mounted at /api/verifications."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.rate_limit import rate_limit_dependency
from app.core.security import AuthenticatedUser, get_current_user
from app.services.verification_service import (
    ClaimantAnswerInput,
    VerificationClueInput,
    VerificationService,
)

router = APIRouter(prefix="/api/verifications", tags=["Ownership Verification"])


class RequestVerificationBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    match_id: str = Field(..., min_length=3, max_length=120)


class SetCluesBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    clues: list[VerificationClueInput] = Field(..., min_length=1, max_length=6)


class SubmitAnswersBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answers: list[ClaimantAnswerInput] = Field(..., min_length=1, max_length=6)


class ReviewBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["approve", "reject"]
    note: str = Field(default="", max_length=400)


@router.get("")
def list_verifications(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = VerificationService()
    items = svc.list_for_user(current_user)
    return {"success": True, "data": [i.model_dump() for i in items]}


@router.post(
    "/request",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("verif_request", max_requests=20, window_seconds=60))],
)
def request_verification(
    payload: RequestVerificationBody,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = VerificationService()
    res = svc.request_verification(payload.match_id, current_user)
    return {"success": True, "data": res.model_dump()}


@router.post(
    "/{request_id}/clues",
    dependencies=[Depends(rate_limit_dependency("verif_clues", max_requests=20, window_seconds=60))],
)
def set_clues(
    request_id: str,
    payload: SetCluesBody,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = VerificationService()
    res = svc.set_finder_clues(request_id, payload.clues, current_user)
    return {"success": True, "data": res.model_dump()}


@router.get("/{request_id}")
def get_verification(
    request_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = VerificationService()
    res = svc.get_verification(request_id, current_user)
    return {"success": True, "data": res.model_dump()}


@router.post(
    "/{request_id}/submit",
    dependencies=[Depends(rate_limit_dependency("verif_submit", max_requests=10, window_seconds=60))],
)
def submit_answers(
    request_id: str,
    payload: SubmitAnswersBody,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = VerificationService()
    res = svc.submit_answers(request_id, payload.answers, current_user)
    return {"success": True, "data": res.model_dump()}


@router.post(
    "/{request_id}/review",
    dependencies=[Depends(rate_limit_dependency("verif_review", max_requests=20, window_seconds=60))],
)
def review_verification(
    request_id: str,
    payload: ReviewBody,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, object]:
    svc = VerificationService()
    res = svc.review_verification(request_id, payload.decision, payload.note, current_user)
    return {"success": True, "data": res.model_dump()}
