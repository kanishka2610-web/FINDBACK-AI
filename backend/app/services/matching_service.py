"""AI-powered Lost & Found matching engine (40% image, 25% description, 20% location, 15% timestamp)."""

from __future__ import annotations

import logging
import math
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import HTTPException, status
from pydantic import BaseModel, Field

from app.core.firebase import get_firestore_client
from app.core.security import AuthenticatedUser
from app.schemas.report import PublicReportResponse
from app.services.image_embedding_service import ImageEmbeddingService
from app.services.location_service import (
    calculate_location_similarity,
    is_within_candidate_radius,
)
from app.services.notification_service import NotificationService
from app.services.report_service import to_public_report_response
from app.services.text_similarity_service import TextSimilarityService
from app.services.timestamp_service import calculate_timestamp_similarity
from app.utils.firestore_queries import stream_participant_docs

logger = logging.getLogger(__name__)

MATCHES_COLLECTION = "matches"
EXCLUDED_REPORT_STATUSES = {"closed", "recovered", "deleted", "archived", "flagged", "suspended"}

MatchCategoryTier = Literal[
    "strong_potential_match",
    "good_potential_match",
    "possible_match",
    "below_threshold",
]

SIMILARITY_DISCLAIMER = (
    "Candidate similarity score only (0-100); does NOT represent probability of ownership."
)


class MatchComponentScores(BaseModel):
    image_similarity: float = Field(..., ge=0.0, le=100.0)
    description_similarity: float = Field(..., ge=0.0, le=100.0)
    location_similarity: float = Field(..., ge=0.0, le=100.0)
    timestamp_similarity: float = Field(..., ge=0.0, le=100.0)


class MatchRecord(BaseModel):
    id: str
    lost_report_id: str
    found_report_id: str
    lost_reporter_id: str
    found_reporter_id: str
    lost_title: str
    found_title: str
    category: str
    scores: MatchComponentScores
    final_score: float = Field(..., ge=0.0, le=100.0)
    match_category: MatchCategoryTier
    distance_km: float = Field(..., ge=0.0)
    time_delta_hours: float | None = None
    has_approximate_time: bool = False
    match_reasons: list[str] = Field(default_factory=list)
    disclaimer: str = SIMILARITY_DISCLAIMER
    status: Literal["suggested", "accepted", "dismissed", "recalculated"] = "suggested"
    workflow_id: str | None = None
    lost_report: PublicReportResponse | None = None
    found_report: PublicReportResponse | None = None
    created_at: str
    updated_at: str


class PaginatedMatchesResponse(BaseModel):
    items: list[MatchRecord]
    page: int
    limit: int
    total: int
    total_pages: int


def classify_match_score(score: float) -> MatchCategoryTier:
    if score >= 85.0:
        return "strong_potential_match"
    if score >= 70.0:
        return "good_potential_match"
    if score >= 50.0:
        return "possible_match"
    return "below_threshold"


def compute_weighted_match_score(
    *,
    image_similarity: float,
    description_similarity: float,
    location_similarity: float,
    timestamp_similarity: float,
) -> float:
    """
    Final Match Score =
      (Image Similarity * 0.40)
    + (Description Similarity * 0.25)
    + (Location Similarity * 0.20)
    + (Timestamp Similarity * 0.15)
    """
    img = max(0.0, min(100.0, image_similarity))
    desc = max(0.0, min(100.0, description_similarity))
    loc = max(0.0, min(100.0, location_similarity))
    ts = max(0.0, min(100.0, timestamp_similarity))
    total = (img * 0.40) + (desc * 0.25) + (loc * 0.20) + (ts * 0.15)
    return round(max(0.0, min(100.0, total)), 2)


def build_match_reasons(
    *,
    image_sim: float,
    desc_sim: float,
    loc_sim: float,
    ts_sim: float,
    distance_km: float,
    same_category: bool,
    shared_colors: list[str],
    has_approx_time: bool,
    used_gemini_visual: bool = False,
) -> list[str]:
    reasons: list[str] = []
    if image_sim >= 65.0:
        reasons.append(
            f"Strong Gemini Vision visual & attribute match ({round(image_sim)}/100)."
            if used_gemini_visual
            else f"Similar item appearance (visual similarity {round(image_sim)}/100)."
        )
    elif image_sim >= 45.0:
        reasons.append(
            f"Comparable Gemini Vision item traits ({round(image_sim)}/100)."
            if used_gemini_visual
            else f"Comparable visual cues ({round(image_sim)}/100)."
        )
    if same_category and shared_colors:
        reasons.append(
            f"Matching category and color ({', '.join(shared_colors[:2])})."
        )
    elif same_category:
        reasons.append("Matching item category.")
    if desc_sim >= 55.0:
        reasons.append("Similar description and identifying characteristics.")
    if loc_sim >= 60.0:
        reasons.append(f"Found close to the reported location (~{distance_km:.2f} km apart).")
    if ts_sim >= 60.0:
        reasons.append(
            "Compatible reporting dates (approximate time window)."
            if has_approx_time
            else "Compatible reporting dates and timing."
        )
    if not reasons:
        reasons.append("Partial overlap across item attributes and location window.")
    return reasons


def _deterministic_match_id(lost_id: str, found_id: str) -> str:
    return f"mat_{lost_id}_{found_id}"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _extract_colors(doc: dict[str, Any]) -> list[str]:
    enrichment = doc.get("ai_enrichment") or {}
    norm_text = enrichment.get("normalized_text") or {}
    colors = norm_text.get("colors") or []
    if colors:
        return [str(c).lower() for c in colors]
    raw_text = f"{doc.get('title', '')} {doc.get('public_description', '')}".lower()
    palette = ("black", "white", "silver", "gray", "blue", "navy", "red", "green", "brown", "tan", "gold")
    return [c for c in palette if c in raw_text]


def _tokenize_visual_terms(text: str) -> set[str]:
    return {
        tok
        for tok in "".join(ch if ch.isalnum() else " " for ch in text.lower()).split()
        if len(tok) >= 3 and tok not in {"the", "and", "with", "item", "uncertain"}
    }


def _compute_gemini_visual_similarity(
    lost_doc: dict[str, Any],
    found_doc: dict[str, Any],
) -> float:
    """Compare Gemini Vision extracted image attributes when CLIP embeddings are absent."""
    lost_imgs = ((lost_doc.get("ai_enrichment") or {}).get("image_analyses")) or []
    found_imgs = ((found_doc.get("ai_enrichment") or {}).get("image_analyses")) or []
    if not lost_imgs or not found_imgs:
        return 0.0

    l_vis: dict[str, Any] = lost_imgs[0] if isinstance(lost_imgs[0], dict) else {}
    f_vis: dict[str, Any] = found_imgs[0] if isinstance(found_imgs[0], dict) else {}
    if l_vis.get("is_fallback") and f_vis.get("is_fallback"):
        return 0.0

    score = 0.0
    l_color = str(l_vis.get("main_color") or "").strip().lower()
    f_color = str(f_vis.get("main_color") or "").strip().lower()
    if l_color and f_color and l_color != "uncertain" and (l_color in f_color or f_color in l_color):
        score += 0.25

    l_brand = str(l_vis.get("brand") or "").strip().lower()
    f_brand = str(f_vis.get("brand") or "").strip().lower()
    if l_brand and f_brand and l_brand != "uncertain" and l_brand == f_brand:
        score += 0.20

    raw_features_l = l_vis.get("distinctive_features")
    features_l = raw_features_l if isinstance(raw_features_l, list) else []
    raw_features_f = f_vis.get("distinctive_features")
    features_f = raw_features_f if isinstance(raw_features_f, list) else []

    l_desc = " ".join(
        [
            str(l_vis.get("item_type") or ""),
            str(l_vis.get("shape_and_material") or ""),
            str(l_vis.get("visual_description") or ""),
            " ".join(str(x) for x in features_l),
        ]
    )
    f_desc = " ".join(
        [
            str(f_vis.get("item_type") or ""),
            str(f_vis.get("shape_and_material") or ""),
            str(f_vis.get("visual_description") or ""),
            " ".join(str(x) for x in features_f),
        ]
    )
    l_tokens = _tokenize_visual_terms(l_desc)
    f_tokens = _tokenize_visual_terms(f_desc)
    if l_tokens and f_tokens:
        jaccard = len(l_tokens & f_tokens) / len(l_tokens | f_tokens)
        score += 0.55 * jaccard

    return round(max(0.0, min(1.0, score)), 4)


def _is_report_active(doc: dict[str, Any]) -> bool:
    status_val = str(doc.get("status") or "open").lower()
    if status_val in EXCLUDED_REPORT_STATUSES:
        return False
    if doc.get("deleted") is True or doc.get("suspended") is True:
        return False
    return True


def _locate_report_for_matching(report_id: str) -> dict[str, Any]:
    db = get_firestore_client()
    for col in ("lost_reports", "found_reports"):
        snap = db.collection(col).document(report_id).get()
        if snap.exists:
            data = snap.to_dict() or {}
            return {**data, "id": report_id}
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail={"code": "REPORT_NOT_FOUND", "message": "Report not found for matching."},
    )


class MatchingService:
    """Computes, persists, and queries Lost <-> Found candidate matches."""

    def __init__(
        self,
        image_embedder: ImageEmbeddingService | None = None,
        text_similarity: TextSimilarityService | None = None,
        *,
        distance_decay_km: float = 8.0,
        max_candidate_radius_km: float = 50.0,
        time_decay_hours: float = 168.0,
    ) -> None:
        self._image_embedder = image_embedder or ImageEmbeddingService()
        self._text_similarity = text_similarity or TextSimilarityService()
        self.distance_decay_km = distance_decay_km
        self.max_candidate_radius_km = max_candidate_radius_km
        self.time_decay_hours = time_decay_hours

    def run_matching_for_report(
        self,
        report_id: str,
        *,
        min_score: float = 50.0,
        recalculate_existing: bool = True,
    ) -> list[MatchRecord]:
        """Search opposite-type reports, pre-filter by status/category/location, and score."""
        db = get_firestore_client()
        source = _locate_report_for_matching(report_id)

        if not _is_report_active(source):
            return []

        source_type = str(source.get("type") or "")
        if source_type not in ("lost", "found"):
            return []

        opposite_collection = "found_reports" if source_type == "lost" else "lost_reports"
        source_loc = source.get("location") or {}
        src_lat = float(source_loc.get("lat", 0.0))
        src_lng = float(source_loc.get("lng", 0.0))
        src_cat = str(source.get("category") or "")

        candidates: list[dict[str, Any]] = []
        for snap in db.collection(opposite_collection).stream():
            cand = {**(snap.to_dict() or {}), "id": snap.id}
            # Rule: never match against self; exclude closed/recovered/deleted/suspended
            if cand["id"] == report_id or not _is_report_active(cand):
                continue
            # Pre-filter 1: category gate (exact match or 'other' wildcard)
            cand_cat = str(cand.get("category") or "")
            if src_cat != "other" and cand_cat != "other" and src_cat != cand_cat:
                continue
            # Pre-filter 2: coarse geospatial radius gate before expensive AI comparisons
            cand_loc = cand.get("location") or {}
            if not is_within_candidate_radius(
                src_lat,
                src_lng,
                float(cand_loc.get("lat", 0.0)),
                float(cand_loc.get("lng", 0.0)),
                max_radius_km=self.max_candidate_radius_km,
            ):
                continue
            candidates.append(cand)

        results: list[MatchRecord] = []
        now_iso = _utc_now_iso()

        for cand in candidates:
            lost_doc = source if source_type == "lost" else cand
            found_doc = cand if source_type == "lost" else source

            lost_id = str(lost_doc["id"])
            found_id = str(found_doc["id"])
            match_id = _deterministic_match_id(lost_id, found_id)

            existing_snap = db.collection(MATCHES_COLLECTION).document(match_id).get()
            existing_data = existing_snap.to_dict() if existing_snap.exists else None
            if existing_data and not recalculate_existing:
                results.append(MatchRecord.model_validate(existing_data))
                continue

            # 1. Image Similarity (0-100): CLIP embeddings first, Gemini Vision visual attributes fallback
            raw_img_sim = self._image_embedder.compare_reports(lost_id, found_id)
            used_gemini_visual = False
            if raw_img_sim == 0.0:
                gemini_img_sim = _compute_gemini_visual_similarity(lost_doc, found_doc)
                if gemini_img_sim > 0.0:
                    raw_img_sim = gemini_img_sim
                    used_gemini_visual = True
            image_score = round(raw_img_sim * 100.0, 2)

            # 2. Description Similarity (0-100)
            lost_text = f"{lost_doc.get('title', '')}. {lost_doc.get('public_description', '')} {lost_doc.get('identifying_marks', '')}".strip()
            found_text = f"{found_doc.get('title', '')}. {found_doc.get('public_description', '')} {found_doc.get('identifying_marks', '')}".strip()
            raw_desc_sim = self._text_similarity.compare_text(
                lost_id,
                found_id,
                fallback_text_a=lost_text,
                fallback_text_b=found_text,
            )
            desc_score = round(raw_desc_sim * 100.0, 2)

            # 3. Location Proximity (0-100)
            l_loc = lost_doc.get("location") or {}
            f_loc = found_doc.get("location") or {}
            dist_km, loc_score = calculate_location_similarity(
                float(l_loc.get("lat", 0.0)),
                float(l_loc.get("lng", 0.0)),
                float(f_loc.get("lat", 0.0)),
                float(f_loc.get("lng", 0.0)),
                decay_scale_km=self.distance_decay_km,
                max_radius_km=self.max_candidate_radius_km,
            )

            # 4. Timestamp Proximity (0-100)
            ts_score, delta_hours, has_approx = calculate_timestamp_similarity(
                str(lost_doc.get("event_timestamp") or ""),
                str(found_doc.get("event_timestamp") or ""),
                decay_hours=self.time_decay_hours,
                lost_time_unknown=bool(lost_doc.get("time_unknown", False)),
                found_time_unknown=bool(found_doc.get("time_unknown", False)),
            )

            final_score = compute_weighted_match_score(
                image_similarity=image_score,
                description_similarity=desc_score,
                location_similarity=loc_score,
                timestamp_similarity=ts_score,
            )
            tier = classify_match_score(final_score)

            if final_score < min_score:
                continue

            lost_colors = set(_extract_colors(lost_doc))
            found_colors = set(_extract_colors(found_doc))
            shared_colors = sorted(lost_colors & found_colors)

            reasons = build_match_reasons(
                image_sim=image_score,
                desc_sim=desc_score,
                loc_sim=loc_score,
                ts_sim=ts_score,
                distance_km=dist_km,
                same_category=str(lost_doc.get("category")) == str(found_doc.get("category")),
                shared_colors=shared_colors,
                has_approx_time=has_approx,
                used_gemini_visual=used_gemini_visual,
            )

            raw_status = existing_data.get("status") if isinstance(existing_data, dict) else None
            preserved_status: Literal["suggested", "accepted", "dismissed", "recalculated"] = (
                "accepted"
                if raw_status == "accepted"
                else ("dismissed" if raw_status == "dismissed" else "suggested")
            )
            record = MatchRecord(
                id=match_id,
                lost_report_id=lost_id,
                found_report_id=found_id,
                lost_reporter_id=str(lost_doc.get("reporter_id") or ""),
                found_reporter_id=str(found_doc.get("reporter_id") or ""),
                lost_title=str(lost_doc.get("title") or ""),
                found_title=str(found_doc.get("title") or ""),
                category=str(lost_doc.get("category") or "other"),
                scores=MatchComponentScores(
                    image_similarity=image_score,
                    description_similarity=desc_score,
                    location_similarity=loc_score,
                    timestamp_similarity=ts_score,
                ),
                final_score=final_score,
                match_category=tier,
                distance_km=dist_km,
                time_delta_hours=delta_hours,
                has_approximate_time=has_approx,
                match_reasons=reasons,
                status=preserved_status,
                workflow_id=existing_data.get("workflow_id") if existing_data else None,
                created_at=existing_data.get("created_at", now_iso) if existing_data else now_iso,
                updated_at=now_iso,
            )

            db.collection(MATCHES_COLLECTION).document(match_id).set(
                record.model_dump(exclude={"lost_report", "found_report"})
            )
            results.append(record)

            # Notify both parties safely without leaking contact details
            try:
                notif_svc = NotificationService()
                ev_type = (
                    "strong_potential_match_found"
                    if record.final_score >= 85.0
                    else "potential_match_discovered"
                )
                notif_svc.notify(
                    recipient_uid=record.lost_reporter_id,
                    event_type=ev_type,
                    title=f"{round(record.final_score)}% Match Found: {record.found_title}",
                    body=(
                        f"A matching {record.category} item was reported ~{record.distance_km:.2f} km away. "
                        "Inspect the match and start ownership verification."
                    ),
                    deep_link=f"/matches/{record.id}",
                    dedup_key=f"match:{record.id}:{ev_type}",
                )
                notif_svc.notify(
                    recipient_uid=record.found_reporter_id,
                    event_type=ev_type,
                    title=f"{round(record.final_score)}% Potential Owner Match",
                    body=(
                        "A lost report closely matches the item you reported found. "
                        "No personal contact details have been shared."
                    ),
                    deep_link=f"/matches/{record.id}",
                    dedup_key=f"match:{record.id}:{ev_type}",
                )
            except Exception as exc:  # noqa: BLE001
                logger.debug("Match notification skipped for %s: %s", record.id, exc)

        results.sort(key=lambda r: r.final_score, reverse=True)
        return results

    def _hydrate_reports(
        self,
        records: list[MatchRecord],
        current_user: AuthenticatedUser,
    ) -> list[MatchRecord]:
        if not records:
            return records
        db = get_firestore_client()
        report_cache: dict[tuple[str, str], PublicReportResponse | None] = {}

        def _fetch_public(col: str, rid: str) -> PublicReportResponse | None:
            key = (col, rid)
            if key in report_cache:
                return report_cache[key]
            snap = db.collection(col).document(rid).get()
            if not snap.exists:
                report_cache[key] = None
                return None
            data = snap.to_dict() or {}
            pub = to_public_report_response(rid, {**data, "id": rid}, requester=current_user, include_secrets=False)
            report_cache[key] = pub
            return pub

        return [
            rec.model_copy(
                update={
                    "lost_report": _fetch_public("lost_reports", rec.lost_report_id),
                    "found_report": _fetch_public("found_reports", rec.found_report_id),
                }
            )
            for rec in records
        ]

    def list_matches_for_user(
        self,
        current_user: AuthenticatedUser,
        *,
        min_score: float = 50.0,
        page: int = 1,
        limit: int = 12,
        include_reports: bool = False,
    ) -> PaginatedMatchesResponse:
        db = get_firestore_client()
        matched: list[MatchRecord] = []

        if current_user.role == "admin":
            raw_docs = [
                (snap.id, snap.to_dict() or {})
                for snap in db.collection(MATCHES_COLLECTION).stream()
            ]
        else:
            raw_docs = stream_participant_docs(
                db,
                MATCHES_COLLECTION,
                ("lost_reporter_id", "found_reporter_id"),
                current_user.uid,
            )

        for doc_id, data in raw_docs:
            record = MatchRecord.model_validate({**data, "id": doc_id})
            if current_user.role != "admin" and current_user.uid not in (
                record.lost_reporter_id,
                record.found_reporter_id,
            ):
                continue
            if record.final_score < min_score:
                continue
            matched.append(record)

        matched.sort(key=lambda m: m.final_score, reverse=True)
        total = len(matched)
        total_pages = max(1, math.ceil(total / limit))
        start = (page - 1) * limit
        page_items = matched[start : start + limit]
        if include_reports:
            page_items = self._hydrate_reports(page_items, current_user)
        return PaginatedMatchesResponse(
            items=page_items,
            page=page,
            limit=limit,
            total=total,
            total_pages=total_pages,
        )

    def get_match(
        self,
        match_id: str,
        current_user: AuthenticatedUser,
        *,
        include_reports: bool = False,
    ) -> MatchRecord:
        db = get_firestore_client()
        snap = db.collection(MATCHES_COLLECTION).document(match_id).get()
        if not snap.exists:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "MATCH_NOT_FOUND", "message": "Match record not found."},
            )
        record = MatchRecord.model_validate({**(snap.to_dict() or {}), "id": match_id})
        if current_user.role != "admin" and current_user.uid not in (
            record.lost_reporter_id,
            record.found_reporter_id,
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "You do not have access to this match."},
            )
        if include_reports:
            return self._hydrate_reports([record], current_user)[0]
        return record

    def update_match_status(
        self,
        match_id: str,
        next_status: Literal["accepted", "dismissed"],
        current_user: AuthenticatedUser,
    ) -> MatchRecord:
        record = self.get_match(match_id, current_user)
        db = get_firestore_client()
        now_iso = _utc_now_iso()
        db.collection(MATCHES_COLLECTION).document(match_id).set(
            {"status": next_status, "updated_at": now_iso}, merge=True
        )
        updated = record.model_copy(update={"status": next_status, "updated_at": now_iso})
        if next_status == "accepted":
            other_uid = (
                record.found_reporter_id
                if current_user.uid == record.lost_reporter_id
                else record.lost_reporter_id
            )
            try:
                NotificationService().notify(
                    recipient_uid=other_uid,
                    event_type="match_accepted",
                    title=f"Match Accepted: {record.lost_title}",
                    body="The other party accepted this match candidate for verification.",
                    deep_link=f"/matches/{match_id}",
                    dedup_key=f"match_accepted:{match_id}",
                )
            except Exception as exc:  # noqa: BLE001
                logger.debug("Accept notification skipped: %s", exc)
        return updated
