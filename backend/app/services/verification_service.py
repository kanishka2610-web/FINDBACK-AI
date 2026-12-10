"""Protected ownership verification service using HMAC hashing, rate limiting, and human review."""

from __future__ import annotations

import hashlib
import hmac
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import HTTPException, status
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.firebase import get_firestore_client
from app.core.security import AuthenticatedUser
from app.services.notification_service import NotificationService
from app.services.recovery_service import RecoveryService
from app.services.user_service import write_audit_log
from app.utils.firestore_queries import stream_participant_docs, stream_where_eq

VERIFICATIONS_COLLECTION = "verification_requests"
MAX_VERIFICATION_ATTEMPTS = 2

VerificationRequestStatus = Literal[
    "awaiting_finder_clues",
    "questions_ready",
    "submitted_for_review",
    "approved",
    "rejected",
    "rate_limited",
]


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _normalize_text(text: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", text.lower()))


def _tokenize_significant(text: str) -> list[str]:
    stop = {"the", "and", "with", "for", "was", "are", "has", "inside", "near"}
    tokens = [t for t in re.findall(r"[a-z0-9]{2,}", text.lower()) if t not in stop]
    return list(dict.fromkeys(tokens))


def hmac_digest(value: str) -> str:
    """Compute keyed HMAC-SHA256 digest so sensitive answers are never stored in plaintext."""
    secret = get_settings().verification_hmac_secret.encode("utf-8")
    normalized = _normalize_text(value).encode("utf-8")
    return hmac.new(secret, normalized, hashlib.sha256).hexdigest()


class VerificationQuestionPublic(BaseModel):
    id: str
    category: str
    question_text: str


class VerificationClueInput(BaseModel):
    id: str = Field(..., min_length=1, max_length=64)
    label: str = Field(..., min_length=2, max_length=120)
    category: str = Field(default="distinctive_mark", max_length=64)
    secret_answer: str = Field(..., min_length=2, max_length=400)


class ClaimantAnswerInput(BaseModel):
    question_id: str = Field(..., min_length=1, max_length=64)
    response: str = Field(..., min_length=1, max_length=500)


class VerificationSummary(BaseModel):
    advisory_score: float = Field(..., ge=0.0, le=100.0)
    matched_clues: int = Field(..., ge=0)
    total_clues: int = Field(..., ge=0)
    human_decision_required: bool = True
    summary_text: str


class VerificationRequestPublic(BaseModel):
    id: str
    match_id: str
    lost_report_id: str
    found_report_id: str
    claimant_uid: str
    finder_uid: str
    item_title: str
    status: VerificationRequestStatus
    attempt_count: int
    max_attempts: int
    questions: list[VerificationQuestionPublic] = Field(default_factory=list)
    summary: VerificationSummary | None = None
    decision_note: str | None = None
    recovery_case_id: str | None = None
    created_at: str
    updated_at: str


class VerificationService:
    """Orchestrates blind challenge-response verification without storing plaintext secrets."""

    def __init__(
        self,
        notifications: NotificationService | None = None,
        recoveries: RecoveryService | None = None,
    ) -> None:
        self._notifications = notifications or NotificationService()
        self._recoveries = recoveries or RecoveryService(notifications=self._notifications)

    def _authorize_participant(self, doc: dict[str, Any], user: AuthenticatedUser) -> None:
        if user.role == "admin":
            return
        if user.uid not in (doc.get("claimant_uid"), doc.get("finder_uid")):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Not authorized to access this verification request."},
            )

    def _to_public(self, doc_id: str, doc: dict[str, Any]) -> VerificationRequestPublic:
        questions = [
            VerificationQuestionPublic(
                id=q["id"],
                category=q.get("category", "distinctive_mark"),
                question_text=q["question_text"],
            )
            for q in doc.get("questions", [])
        ]
        summary_raw = doc.get("summary")
        summary = VerificationSummary(**summary_raw) if summary_raw else None
        return VerificationRequestPublic(
            id=doc_id,
            match_id=str(doc.get("match_id") or ""),
            lost_report_id=str(doc.get("lost_report_id") or ""),
            found_report_id=str(doc.get("found_report_id") or ""),
            claimant_uid=str(doc.get("claimant_uid") or ""),
            finder_uid=str(doc.get("finder_uid") or ""),
            item_title=str(doc.get("item_title") or ""),
            status=doc.get("status", "awaiting_finder_clues"),
            attempt_count=int(doc.get("attempt_count", 0)),
            max_attempts=int(doc.get("max_attempts", MAX_VERIFICATION_ATTEMPTS)),
            questions=questions,
            summary=summary,
            decision_note=doc.get("decision_note"),
            recovery_case_id=doc.get("recovery_case_id"),
            created_at=str(doc.get("created_at") or ""),
            updated_at=str(doc.get("updated_at") or ""),
        )

    def request_verification(
        self,
        match_id: str,
        current_user: AuthenticatedUser,
    ) -> VerificationRequestPublic:
        """Step 1-2: Claimant initiates verification for a match; alerts finder."""
        db = get_firestore_client()
        match_snap = db.collection("matches").document(match_id).get()
        if not match_snap.exists:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "MATCH_NOT_FOUND", "message": "Match record not found."},
            )
        match_data = match_snap.to_dict() or {}
        claimant_uid = str(match_data.get("lost_reporter_id") or "")
        finder_uid = str(match_data.get("found_reporter_id") or "")

        if current_user.role != "admin" and current_user.uid != claimant_uid:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "UNAUTHORIZED_CLAIM", "message": "Only the lost-report owner can claim this match."},
            )

        # Idempotent check for existing request on same match
        for snap in stream_where_eq(db, VERIFICATIONS_COLLECTION, "match_id", match_id):
            existing = snap.to_dict() or {}
            if existing.get("match_id") == match_id:
                return self._to_public(snap.id, existing)

        req_id = f"ver_{uuid.uuid4().hex[:12]}"
        now_iso = _utc_now_iso()
        found_id = str(match_data.get("found_report_id") or "")

        # Seed initial hashed clues if finder already provided private_clues on found report
        hashed_clues, questions = self._load_and_hash_found_report_clues(found_id)
        initial_status: VerificationRequestStatus = (
            "questions_ready" if questions else "awaiting_finder_clues"
        )

        doc: dict[str, Any] = {
            "id": req_id,
            "match_id": match_id,
            "lost_report_id": str(match_data.get("lost_report_id") or ""),
            "found_report_id": found_id,
            "claimant_uid": claimant_uid,
            "finder_uid": finder_uid,
            "item_title": str(match_data.get("lost_title") or match_data.get("found_title") or "Matched Item"),
            "status": initial_status,
            "attempt_count": 0,
            "max_attempts": MAX_VERIFICATION_ATTEMPTS,
            "questions": questions,
            "hashed_clues": hashed_clues,  # Never plaintext, never returned in public model
            "submitted_answer_hashes": [],
            "summary": None,
            "decision_note": None,
            "recovery_case_id": None,
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        db.collection(VERIFICATIONS_COLLECTION).document(req_id).set(doc)

        write_audit_log(
            actor_uid=current_user.uid,
            action="verification.requested",
            target_collection=VERIFICATIONS_COLLECTION,
            target_id=req_id,
            metadata={"match_id": match_id},
        )
        self._notifications.notify(
            recipient_uid=finder_uid,
            event_type="verification_requested",
            title=f"Verification Requested: {doc['item_title']}",
            body="A potential owner requested ownership verification. Confirm or add private clues.",
            deep_link="/verification",
            dedup_key=f"ver_req:{req_id}",
        )
        return self._to_public(req_id, doc)

    def _load_and_hash_found_report_clues(
        self, found_report_id: str
    ) -> tuple[list[dict[str, Any]], list[dict[str, str]]]:
        db = get_firestore_client()
        secret_snap = (
            db.collection("found_reports")
            .document(found_report_id)
            .collection("private_clues")
            .document("secret")
            .get()
        )
        if not secret_snap.exists:
            return [], []

        raw_clues = (secret_snap.to_dict() or {}).get("private_clues") or []
        hashed: list[dict[str, Any]] = []
        questions: list[dict[str, str]] = []
        for idx, clue in enumerate(raw_clues[:5], start=1):
            cid = str(clue.get("id") or f"q_{idx}")
            label = str(clue.get("label") or "distinctive detail")
            secret_val = str(clue.get("value") or "")
            if not secret_val.strip():
                continue
            hashed.append(
                {
                    "id": cid,
                    "answer_hmac": hmac_digest(secret_val),
                    "token_hmacs": [hmac_digest(tok) for tok in _tokenize_significant(secret_val)],
                }
            )
            questions.append(
                {
                    "id": cid,
                    "category": "private_clue",
                    "question_text": f"Provide the exact private detail for: {label}.",
                }
            )
        return hashed, questions

    def set_finder_clues(
        self,
        request_id: str,
        clues: list[VerificationClueInput],
        current_user: AuthenticatedUser,
    ) -> VerificationRequestPublic:
        """Step 3: Finder provides private clues (hashed immediately via HMAC; never plaintext)."""
        db = get_firestore_client()
        doc_ref = db.collection(VERIFICATIONS_COLLECTION).document(request_id)
        snap = doc_ref.get()
        if not snap.exists:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Verification request not found."})

        doc = snap.to_dict() or {}
        if current_user.role != "admin" and current_user.uid != doc.get("finder_uid"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Only the finder or admin can set private clues."},
            )

        hashed_clues: list[dict[str, Any]] = []
        questions: list[dict[str, str]] = []
        for c in clues:
            hashed_clues.append(
                {
                    "id": c.id,
                    "answer_hmac": hmac_digest(c.secret_answer),
                    "token_hmacs": [hmac_digest(tok) for tok in _tokenize_significant(c.secret_answer)],
                }
            )
            questions.append(
                {
                    "id": c.id,
                    "category": c.category,
                    "question_text": f"Describe the private {c.category.replace('_', ' ')} ({c.label}).",
                }
            )

        now_iso = _utc_now_iso()
        updates = {
            "hashed_clues": hashed_clues,
            "questions": questions,
            "status": "questions_ready",
            "updated_at": now_iso,
        }
        doc_ref.set(updates, merge=True)
        write_audit_log(
            actor_uid=current_user.uid,
            action="verification.clues_configured",
            target_collection=VERIFICATIONS_COLLECTION,
            target_id=request_id,
            metadata={"clue_count": len(hashed_clues)},
        )
        return self._to_public(request_id, {**doc, **updates})

    def list_for_user(self, current_user: AuthenticatedUser) -> list[VerificationRequestPublic]:
        db = get_firestore_client()
        items: list[VerificationRequestPublic] = []
        raw_docs = (
            [(snap.id, snap.to_dict() or {}) for snap in db.collection(VERIFICATIONS_COLLECTION).stream()]
            if current_user.role == "admin"
            else stream_participant_docs(
                db, VERIFICATIONS_COLLECTION, ("claimant_uid", "finder_uid"), current_user.uid
            )
        )
        for doc_id, doc in raw_docs:
            if current_user.role == "admin" or current_user.uid in (
                doc.get("claimant_uid"),
                doc.get("finder_uid"),
            ):
                items.append(self._to_public(doc_id, doc))
        items.sort(key=lambda v: v.updated_at, reverse=True)
        return items

    def get_verification(
        self, request_id: str, current_user: AuthenticatedUser
    ) -> VerificationRequestPublic:
        db = get_firestore_client()
        snap = db.collection(VERIFICATIONS_COLLECTION).document(request_id).get()
        if not snap.exists:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Verification request not found."})
        doc = snap.to_dict() or {}
        self._authorize_participant(doc, current_user)
        return self._to_public(request_id, doc)

    def submit_answers(
        self,
        request_id: str,
        answers: list[ClaimantAnswerInput],
        current_user: AuthenticatedUser,
    ) -> VerificationRequestPublic:
        """Step 4-6: Rate-limited protected comparison via HMAC digests; never stores plaintext answers."""
        db = get_firestore_client()
        doc_ref = db.collection(VERIFICATIONS_COLLECTION).document(request_id)
        snap = doc_ref.get()
        if not snap.exists:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Verification request not found."})

        doc = snap.to_dict() or {}
        if current_user.role != "admin" and current_user.uid != doc.get("claimant_uid"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Only the claimant can submit verification answers."},
            )

        if doc.get("status") in ("approved", "rejected"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "ALREADY_DECIDED", "message": "Verification request has already been decided."},
            )

        attempt_count = int(doc.get("attempt_count", 0))
        max_attempts = int(doc.get("max_attempts", MAX_VERIFICATION_ATTEMPTS))
        if attempt_count >= max_attempts:
            doc_ref.set({"status": "rate_limited", "updated_at": _utc_now_iso()}, merge=True)
            write_audit_log(
                actor_uid=current_user.uid,
                action="verification.rate_limited",
                target_collection=VERIFICATIONS_COLLECTION,
                target_id=request_id,
            )
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "RATE_LIMITED",
                    "message": f"Maximum verification attempts ({max_attempts}) exceeded.",
                },
            )

        hashed_clues: list[dict[str, Any]] = doc.get("hashed_clues") or []
        ans_by_id = {a.question_id: a.response for a in answers}

        matched_clues = 0
        clue_scores: list[float] = []
        submitted_hashes: list[dict[str, Any]] = []

        for clue in hashed_clues:
            cid = clue["id"]
            raw_resp = ans_by_id.get(cid, "")
            resp_hmac = hmac_digest(raw_resp)
            resp_token_hmacs = {hmac_digest(t) for t in _tokenize_significant(raw_resp)}

            submitted_hashes.append(
                {
                    "question_id": cid,
                    "response_hmac": resp_hmac,
                    "token_count": len(resp_token_hmacs),
                }
            )

            expected_hmac = clue["answer_hmac"]
            expected_tokens = set(clue.get("token_hmacs") or [])

            if hmac.compare_digest(resp_hmac, expected_hmac):
                clue_scores.append(1.0)
                matched_clues += 1
            elif expected_tokens and resp_token_hmacs:
                overlap = len(expected_tokens & resp_token_hmacs) / len(expected_tokens)
                clue_scores.append(overlap)
                if overlap >= 0.6:
                    matched_clues += 1
            else:
                clue_scores.append(0.0)

        total_clues = len(hashed_clues)
        advisory_score = round((sum(clue_scores) / max(1, total_clues)) * 100.0, 2) if total_clues > 0 else 0.0

        summary = VerificationSummary(
            advisory_score=advisory_score,
            matched_clues=matched_clues,
            total_clues=total_clues,
            human_decision_required=True,
            summary_text=(
                f"Protected HMAC comparison matched {matched_clues}/{total_clues} private clue(s) "
                f"(advisory {advisory_score:.0f}/100). Finder or admin approval is required."
            ),
        )

        new_attempts = attempt_count + 1
        now_iso = _utc_now_iso()
        updates = {
            "attempt_count": new_attempts,
            "submitted_answer_hashes": submitted_hashes,
            "summary": summary.model_dump(),
            "status": "submitted_for_review",
            "updated_at": now_iso,
        }
        doc_ref.set(updates, merge=True)

        write_audit_log(
            actor_uid=current_user.uid,
            action="verification.answers_submitted",
            target_collection=VERIFICATIONS_COLLECTION,
            target_id=request_id,
            metadata={"attempt": new_attempts, "advisory_score": advisory_score},
        )
        self._notifications.notify(
            recipient_uid=str(doc.get("finder_uid") or ""),
            event_type="verification_submitted",
            title=f"Verification Response Submitted: {doc.get('item_title', 'Item')}",
            body=f"Attempt {new_attempts}/{max_attempts} ready for your human approval decision.",
            deep_link="/verification",
            dedup_key=f"ver_sub:{request_id}:{new_attempts}",
        )
        return self._to_public(request_id, {**doc, **updates})

    def review_verification(
        self,
        request_id: str,
        decision: Literal["approve", "reject"],
        note: str,
        current_user: AuthenticatedUser,
    ) -> VerificationRequestPublic:
        """Step 7-8: Mandatory human approval/rejection by finder or authorized admin."""
        db = get_firestore_client()
        doc_ref = db.collection(VERIFICATIONS_COLLECTION).document(request_id)
        snap = doc_ref.get()
        if not snap.exists:
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Verification request not found."})

        doc = snap.to_dict() or {}
        # Claimant can NEVER approve or reject their own verification!
        if current_user.role != "admin" and current_user.uid != doc.get("finder_uid"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "FORBIDDEN",
                    "message": "Only the finder or an authorized administrator can decide verification.",
                },
            )

        now_iso = _utc_now_iso()
        next_status: VerificationRequestStatus = "approved" if decision == "approve" else "rejected"
        recovery_case_id = doc.get("recovery_case_id")

        if decision == "approve" and not recovery_case_id:
            case = self._recoveries.create_case_from_approval(
                verification_request_id=request_id,
                match_id=str(doc.get("match_id") or ""),
                lost_report_id=str(doc.get("lost_report_id") or ""),
                found_report_id=str(doc.get("found_report_id") or ""),
                claimant_uid=str(doc.get("claimant_uid") or ""),
                finder_uid=str(doc.get("finder_uid") or ""),
                item_title=str(doc.get("item_title") or ""),
                approved_by_uid=current_user.uid,
            )
            recovery_case_id = case.id

        updates = {
            "status": next_status,
            "decision_note": note,
            "decided_by_uid": current_user.uid,
            "recovery_case_id": recovery_case_id,
            "updated_at": now_iso,
        }
        doc_ref.set(updates, merge=True)

        write_audit_log(
            actor_uid=current_user.uid,
            action=f"verification.{next_status}",
            target_collection=VERIFICATIONS_COLLECTION,
            target_id=request_id,
            metadata={"note": note, "recovery_case_id": recovery_case_id},
        )
        self._notifications.notify(
            recipient_uid=str(doc.get("claimant_uid") or ""),
            event_type="verification_decided",
            title=f"Verification {'Approved' if decision == 'approve' else 'Rejected'}",
            body=(
                "Ownership approved! Coordinate a safe public handover in your Recovery Center."
                if decision == "approve"
                else f"Verification was rejected: {note or 'Evidence did not match finder clues.'}"
            ),
            deep_link="/verification",
            dedup_key=f"ver_dec:{request_id}:{next_status}",
        )
        return self._to_public(request_id, {**doc, **updates})
