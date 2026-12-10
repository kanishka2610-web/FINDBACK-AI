"""Shared Firestore query helpers with graceful FakeFirestore fallback for unit tests."""

from __future__ import annotations

from typing import Any


def stream_where_eq(db: Any, collection_name: str, field: str, value: Any) -> list[Any]:
    """Query `collection_name` with server-side `FieldFilter(field, '==', value)` when supported."""
    col_ref = db.collection(collection_name)
    if hasattr(col_ref, "where"):
        try:
            from google.cloud.firestore_v1.base_query import FieldFilter

            return list(col_ref.where(filter=FieldFilter(field, "==", value)).stream())
        except Exception:  # noqa: BLE001
            pass
    return [
        snap
        for snap in col_ref.stream()
        if (snap.to_dict() or {}).get(field) == value
    ]


def stream_participant_docs(
    db: Any,
    collection_name: str,
    participant_fields: tuple[str, ...],
    uid: str,
) -> list[tuple[str, dict[str, Any]]]:
    """Fetch deduplicated docs where any `participant_fields` matches `uid`."""
    seen: dict[str, dict[str, Any]] = {}
    for field in participant_fields:
        for snap in stream_where_eq(db, collection_name, field, uid):
            if snap.id not in seen:
                seen[snap.id] = snap.to_dict() or {}
    return list(seen.items())
