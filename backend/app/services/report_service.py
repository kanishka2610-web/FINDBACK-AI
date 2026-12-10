"""Lost & Found report service backed by Cloud Firestore with strict secret isolation."""

from __future__ import annotations

import math
import threading
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, status

from app.core.firebase import get_firestore_client
from app.core.security import AuthenticatedUser
from app.schemas.report import (
    ItemCategory,
    PaginatedReportsResponse,
    PrivateClueInput,
    PublicLocation,
    PublicReportResponse,
    ReportCreateRequest,
    ReportStatus,
    ReportType,
    ReportUpdateRequest,
)
from app.services.upload_service import verify_image_ownership
from app.services.user_service import write_audit_log
from app.utils.privacy import (
    fuzz_coordinates,
    sanitize_public_address_label,
    sanitize_public_text,
)

COLLECTION_BY_TYPE: dict[ReportType, str] = {
    "lost": "lost_reports",
    "found": "found_reports",
}

_stats_lock = threading.Lock()
_stats_cache: dict[str, Any] = {"expires_at": 0.0, "data": None}


def invalidate_public_stats_cache() -> None:
    with _stats_lock:
        _stats_cache["expires_at"] = 0.0
        _stats_cache["data"] = None


def get_public_stats(ttl_seconds: float = 30.0) -> dict[str, int]:
    """Return aggregated public lost/found/recovered counts with short TTL caching."""
    now = time.monotonic()
    with _stats_lock:
        if _stats_cache["data"] is not None and now < float(_stats_cache["expires_at"]):
            return dict(_stats_cache["data"])

    db = get_firestore_client()
    lost_count = 0
    found_count = 0
    recovered_count = 0

    for report_type, col in COLLECTION_BY_TYPE.items():
        for snap in db.collection(col).stream():
            d = snap.to_dict() or {}
            st = str(d.get("status") or "open")
            if st == "archived":
                continue
            if st == "recovered":
                recovered_count += 1
            if report_type == "lost":
                lost_count += 1
            else:
                found_count += 1

    result = {
        "active_lost_count": lost_count,
        "active_found_count": found_count,
        "verified_recoveries_count": recovered_count,
    }
    with _stats_lock:
        _stats_cache["data"] = result
        _stats_cache["expires_at"] = time.monotonic() + ttl_seconds
    return dict(result)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def to_public_report_response(
    doc_id: str,
    data: dict[str, Any],
    requester: AuthenticatedUser | None = None,
    include_secrets: bool = False,
) -> PublicReportResponse:
    reporter_id = str(data.get("reporter_id") or "")
    is_owner = bool(requester and requester.uid == reporter_id)
    is_admin = bool(requester and requester.role == "admin")

    private_clues: list[PrivateClueInput] | None = None
    if include_secrets and (is_owner or is_admin):
        collection_name = COLLECTION_BY_TYPE[data["type"]]
        db = get_firestore_client()
        secret_snap = (
            db.collection(collection_name)
            .document(doc_id)
            .collection("private_clues")
            .document("secret")
            .get()
        )
        if secret_snap.exists:
            raw_clues = (secret_snap.to_dict() or {}).get("private_clues", [])
            private_clues = [PrivateClueInput(**c) for c in raw_clues]

    loc_raw = data.get("location") or {}
    return PublicReportResponse(
        id=doc_id,
        type=data["type"],
        reporter_id=reporter_id,
        reporter_display_name=str(data.get("reporter_display_name") or "Community Member"),
        title=str(data.get("title") or ""),
        category=data["category"],
        public_description=str(data.get("public_description") or ""),
        identifying_marks=str(data.get("identifying_marks") or ""),
        event_timestamp=str(data.get("event_timestamp") or ""),
        location=PublicLocation(
            lat=float(loc_raw.get("lat", 0.0)),
            lng=float(loc_raw.get("lng", 0.0)),
            address_label=str(loc_raw.get("address_label") or "Approximate Area"),
            fuzzy_radius_meters=int(loc_raw.get("fuzzy_radius_meters", 150)),
        ),
        image_urls=[str(u) for u in data.get("image_urls", [])],
        status=data.get("status", "open"),
        has_private_clues=bool(data.get("has_private_clues", False)),
        is_owner=is_owner,
        private_clues=private_clues,
        created_at=str(data.get("created_at") or ""),
        updated_at=str(data.get("updated_at") or ""),
    )


def create_report(
    report_type: ReportType,
    payload: ReportCreateRequest,
    current_user: AuthenticatedUser,
) -> PublicReportResponse:
    """Create a lost or found report and isolate private clues & exact coordinates."""
    verify_image_ownership(
        payload.image_urls,
        current_user.uid,
        is_admin=current_user.role == "admin",
    )
    db = get_firestore_client()
    collection_name = COLLECTION_BY_TYPE[report_type]
    report_id = f"{'lost' if report_type == 'lost' else 'found'}_{uuid.uuid4().hex[:12]}"
    now_iso = _utc_now_iso()

    pub_lat, pub_lng = fuzz_coordinates(payload.location.lat, payload.location.lng, report_id)
    pub_label = sanitize_public_address_label(payload.location.address_label)
    pub_desc = sanitize_public_text(payload.public_description)
    pub_marks = sanitize_public_text(payload.identifying_marks)

    public_doc: dict[str, Any] = {
        "id": report_id,
        "type": report_type,
        "reporter_id": current_user.uid,
        "reporter_display_name": current_user.full_name
        or (current_user.email.split("@")[0] if current_user.email else "Community Member"),
        "title": sanitize_public_text(payload.title),
        "category": payload.category,
        "public_description": pub_desc,
        "identifying_marks": pub_marks,
        "event_timestamp": payload.event_timestamp,
        "location": {
            "lat": pub_lat,
            "lng": pub_lng,
            "address_label": pub_label,
            "fuzzy_radius_meters": 150,
        },
        "image_urls": payload.image_urls,
        "status": "open",
        "has_private_clues": len(payload.private_clues) > 0,
        "created_at": now_iso,
        "updated_at": now_iso,
    }

    doc_ref = db.collection(collection_name).document(report_id)
    doc_ref.set(public_doc)

    # Isolate private clues & exact un-fuzzed coordinates in protected subcollection
    doc_ref.collection("private_clues").document("secret").set(
        {
            "exact_location": payload.location.model_dump(),
            "private_clues": [c.model_dump() for c in payload.private_clues],
            "updated_at": now_iso,
        }
    )

    write_audit_log(
        actor_uid=current_user.uid,
        action=f"report.{report_type}_created",
        target_collection=collection_name,
        target_id=report_id,
    )
    invalidate_public_stats_cache()

    return to_public_report_response(report_id, public_doc, requester=current_user, include_secrets=True)


def _locate_report_doc(report_id: str) -> tuple[str, dict[str, Any]]:
    db = get_firestore_client()
    for collection_name in ("lost_reports", "found_reports"):
        snap = db.collection(collection_name).document(report_id).get()
        if snap.exists:
            data = snap.to_dict() or {}
            return collection_name, {**data, "id": report_id}
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail={"code": "REPORT_NOT_FOUND", "message": "Report not found."},
    )


def list_reports(
    *,
    report_type: ReportType | None = None,
    category: ItemCategory | None = None,
    search: str | None = None,
    location_query: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    report_status: ReportStatus | None = None,
    reporter_id: str | None = None,
    page: int = 1,
    limit: int = 12,
    requester: AuthenticatedUser | None = None,
) -> PaginatedReportsResponse:
    db = get_firestore_client()
    collections = (
        [COLLECTION_BY_TYPE[report_type]]
        if report_type is not None
        else ["lost_reports", "found_reports"]
    )

    records: list[tuple[str, dict[str, Any]]] = []
    for col in collections:
        query_ref: Any = db.collection(col)
        if hasattr(query_ref, "where"):
            try:
                from google.cloud.firestore_v1.base_query import FieldFilter

                if category:
                    query_ref = query_ref.where(filter=FieldFilter("category", "==", category))
                if report_status:
                    query_ref = query_ref.where(filter=FieldFilter("status", "==", report_status))
                if reporter_id:
                    query_ref = query_ref.where(filter=FieldFilter("reporter_id", "==", reporter_id))
            except Exception:
                query_ref = db.collection(col)

        for snap in query_ref.stream():
            data = snap.to_dict() or {}
            records.append((snap.id, {**data, "id": snap.id}))

    filtered: list[PublicReportResponse] = []
    q = (search or "").strip().lower()
    loc_q = (location_query or "").strip().lower()

    for doc_id, data in records:
        if data.get("status") == "archived" and reporter_id != data.get("reporter_id"):
            continue
        if category and data.get("category") != category:
            continue
        if report_status and data.get("status") != report_status:
            continue
        if reporter_id and data.get("reporter_id") != reporter_id:
            continue
        if q:
            haystack = " ".join(
                [
                    str(data.get("title", "")),
                    str(data.get("public_description", "")),
                    str(data.get("identifying_marks", "")),
                ]
            ).lower()
            if q not in haystack:
                continue
        if loc_q:
            addr = str((data.get("location") or {}).get("address_label", "")).lower()
            if loc_q not in addr:
                continue
        if date_from and str(data.get("event_timestamp", "")) < date_from:
            continue
        if date_to:
            date_to_end = f"{date_to}T23:59:59"
            if str(data.get("event_timestamp", "")) > date_to_end:
                continue

        filtered.append(to_public_report_response(doc_id, data, requester=requester, include_secrets=False))

    filtered.sort(key=lambda r: r.created_at, reverse=True)
    total = len(filtered)
    total_pages = max(1, math.ceil(total / limit))
    start = (page - 1) * limit
    end = start + limit

    return PaginatedReportsResponse(
        items=filtered[start:end],
        page=page,
        limit=limit,
        total=total,
        total_pages=total_pages,
    )


def get_report_by_id(
    report_id: str,
    requester: AuthenticatedUser | None = None,
) -> PublicReportResponse:
    _col, data = _locate_report_doc(report_id)
    return to_public_report_response(report_id, data, requester=requester, include_secrets=True)


def update_report(
    report_id: str,
    payload: ReportUpdateRequest,
    current_user: AuthenticatedUser,
) -> PublicReportResponse:
    collection_name, existing = _locate_report_doc(report_id)
    is_owner = existing.get("reporter_id") == current_user.uid
    is_admin = current_user.role == "admin"

    if not is_owner and not is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "Only the report owner or an admin can edit this report."},
        )

    if payload.status == "flagged" and not is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "Only administrators can flag reports."},
        )

    updates: dict[str, Any] = {}
    if payload.title is not None:
        updates["title"] = sanitize_public_text(payload.title)
    if payload.category is not None:
        updates["category"] = payload.category
    if payload.public_description is not None:
        updates["public_description"] = sanitize_public_text(payload.public_description)
    if payload.identifying_marks is not None:
        updates["identifying_marks"] = sanitize_public_text(payload.identifying_marks)
    if payload.event_timestamp is not None:
        updates["event_timestamp"] = payload.event_timestamp
    if payload.status is not None:
        updates["status"] = payload.status
    if payload.location is not None:
        pub_lat, pub_lng = fuzz_coordinates(payload.location.lat, payload.location.lng, report_id)
        updates["location"] = {
            "lat": pub_lat,
            "lng": pub_lng,
            "address_label": sanitize_public_address_label(payload.location.address_label),
            "fuzzy_radius_meters": 150,
        }

    db = get_firestore_client()
    if updates:
        updates["updated_at"] = _utc_now_iso()
        db.collection(collection_name).document(report_id).set(updates, merge=True)
        write_audit_log(
            actor_uid=current_user.uid,
            action="report.updated",
            target_collection=collection_name,
            target_id=report_id,
            metadata={"fields": list(updates.keys())},
        )
        invalidate_public_stats_cache()

    _, updated = _locate_report_doc(report_id)
    return to_public_report_response(report_id, updated, requester=current_user, include_secrets=True)


def delete_report(report_id: str, current_user: AuthenticatedUser) -> dict[str, object]:
    collection_name, existing = _locate_report_doc(report_id)
    is_owner = existing.get("reporter_id") == current_user.uid
    is_admin = current_user.role == "admin"

    if not is_owner and not is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "Only the report owner or an admin can delete this report."},
        )

    db = get_firestore_client()
    doc_ref = db.collection(collection_name).document(report_id)
    doc_ref.collection("private_clues").document("secret").delete()
    doc_ref.delete()

    write_audit_log(
        actor_uid=current_user.uid,
        action="report.deleted",
        target_collection=collection_name,
        target_id=report_id,
    )
    invalidate_public_stats_cache()
    return {"deleted": True, "id": report_id}
