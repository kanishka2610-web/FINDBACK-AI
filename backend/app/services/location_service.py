"""Geospatial distance calculation and configurable proximity scoring (0-100)."""

from __future__ import annotations

import math

from app.utils.geo import haversine_km


def calculate_distance_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Return Haversine distance in kilometers between two coordinate pairs."""
    return haversine_km(lat1, lng1, lat2, lng2)


def calculate_location_similarity(
    lat1: float,
    lng1: float,
    lat2: float,
    lng2: float,
    *,
    decay_scale_km: float = 8.0,
    max_radius_km: float = 50.0,
) -> tuple[float, float]:
    """
    Compute (distance_km, location_similarity_0_to_100).

    Closer locations receive higher scores using configurable exponential decay.
    Beyond max_radius_km, location similarity tapers toward 0.
    """
    distance_km = calculate_distance_km(lat1, lng1, lat2, lng2)
    if distance_km <= 0.0:
        return 0.0, 100.0
    if max_radius_km > 0 and distance_km > max_radius_km:
        return distance_km, 0.0

    scale = max(0.5, decay_scale_km)
    score = 100.0 * math.exp(-distance_km / scale)
    return distance_km, round(max(0.0, min(100.0, score)), 2)


def is_within_candidate_radius(
    lat1: float,
    lng1: float,
    lat2: float,
    lng2: float,
    *,
    max_radius_km: float = 50.0,
) -> bool:
    """Fast geospatial pre-filter before running expensive AI comparisons."""
    return calculate_distance_km(lat1, lng1, lat2, lng2) <= max_radius_km
