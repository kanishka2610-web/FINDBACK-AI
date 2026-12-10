"""Geospatial and temporal proximity scoring helpers."""

from __future__ import annotations

import math
from datetime import datetime, timezone


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Calculate great-circle distance in kilometers between two WGS84 points."""
    earth_radius_km = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lng / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return round(earth_radius_km * c, 3)


def geographic_proximity_score(distance_km: float, scale_km: float = 8.0) -> float:
    """Convert Haversine distance into an exponential proximity score in [0, 1]."""
    if distance_km <= 0:
        return 1.0
    return round(math.exp(-distance_km / max(0.5, scale_km)), 4)


def timestamp_proximity_score(
    lost_iso: str,
    found_iso: str,
    decay_hours: float = 168.0,
) -> float:
    """Score temporal plausibility between lost and found timestamps in [0, 1]."""
    try:
        lost_dt = datetime.fromisoformat(lost_iso.replace("Z", "+00:00"))
        found_dt = datetime.fromisoformat(found_iso.replace("Z", "+00:00"))
        if lost_dt.tzinfo is None:
            lost_dt = lost_dt.replace(tzinfo=timezone.utc)
        if found_dt.tzinfo is None:
            found_dt = found_dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return 0.5

    delta_hours = (found_dt - lost_dt).total_seconds() / 3600.0
    if delta_hours < -24.0:
        # Found well before reported lost -> low plausibility
        return 0.1
    if delta_hours < 0:
        # Within 24h user recall tolerance
        return round(0.65 * math.exp(-abs(delta_hours) / 24.0), 4)
    return round(math.exp(-delta_hours / max(1.0, decay_hours)), 4)
