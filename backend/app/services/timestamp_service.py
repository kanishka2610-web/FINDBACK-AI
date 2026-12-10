"""Timestamp comparison with configurable decay and unknown/approximate time handling."""

from __future__ import annotations

import math
import re
from datetime import datetime, timezone

DATE_ONLY_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MIDNIGHT_ISO_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}T00:00(:00)?(\.0+)?(Z|[+-]\d{2}:\d{2})?$")


def parse_report_timestamp(raw_ts: str) -> tuple[datetime | None, bool]:
    """
    Parse ISO timestamp or date-only string.

    Returns (parsed_utc_datetime, is_approximate_time).
    Date-only strings (YYYY-MM-DD) or explicit midnight placeholders are flagged
    as approximate rather than treated as exact timestamps.
    """
    cleaned = (raw_ts or "").strip()
    if not cleaned:
        return None, True

    if DATE_ONLY_PATTERN.match(cleaned):
        try:
            dt = datetime.fromisoformat(f"{cleaned}T12:00:00+00:00")
            return dt, True
        except ValueError:
            return None, True

    is_approx = bool(MIDNIGHT_ISO_PATTERN.match(cleaned))
    try:
        dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc), is_approx
    except ValueError:
        return None, True


def calculate_timestamp_similarity(
    lost_ts: str,
    found_ts: str,
    *,
    decay_hours: float = 168.0,
    lost_time_unknown: bool = False,
    found_time_unknown: bool = False,
    recall_grace_hours: float = 24.0,
) -> tuple[float, float | None, bool]:
    """
    Compare lost & found timestamps and return:
    (similarity_0_to_100, delta_hours, has_approximate_time).

    Never assumes an unknown/approximate time is an exact timestamp:
    - When either timestamp is date-only / unknown time, comparisons use day-level
      granularity with an uncertainty tolerance window instead of strict hour penalties.
    """
    lost_dt, lost_inferred_approx = parse_report_timestamp(lost_ts)
    found_dt, found_inferred_approx = parse_report_timestamp(found_ts)

    if lost_dt is None or found_dt is None:
        return 50.0, None, True

    is_approx = (
        lost_time_unknown
        or found_time_unknown
        or lost_inferred_approx
        or found_inferred_approx
    )
    delta_hours = round((found_dt - lost_dt).total_seconds() / 3600.0, 2)
    scale = max(12.0, decay_hours)

    if is_approx:
        # Compare at day granularity so unknown times never receive false precision penalties
        day_diff = (found_dt.date() - lost_dt.date()).days
        if day_diff < -1:
            return 15.0, delta_hours, True
        effective_hours = max(0.0, day_diff * 24.0)
        # Apply mild uncertainty dampening (capped at 90 max when exact time is unknown)
        score = 90.0 * math.exp(-effective_hours / scale)
        return round(max(0.0, min(90.0, score)), 2), delta_hours, True

    if delta_hours < -recall_grace_hours:
        # Found significantly before reported lost
        return 10.0, delta_hours, False

    if delta_hours < 0:
        # Within user recall grace window
        score = 72.0 * math.exp(-abs(delta_hours) / max(1.0, recall_grace_hours))
        return round(max(0.0, min(100.0, score)), 2), delta_hours, False

    score = 100.0 * math.exp(-delta_hours / scale)
    return round(max(0.0, min(100.0, score)), 2), delta_hours, False
