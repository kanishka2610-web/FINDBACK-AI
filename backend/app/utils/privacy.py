"""Privacy-preserving geolocation jitter and address/PII sanitization."""

from __future__ import annotations

import hashlib
import math
import re

PHONE_PATTERN = re.compile(r"(?:\+?\d[\d\s\-()]{7,}\d)")
EMAIL_PATTERN = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
HOME_STREET_PATTERN = re.compile(
    r"\b\d{1,5}\s+[A-Za-z0-9.\-'\s]{2,35}\s+"
    r"(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct|Way|Place|Pl|Apt|Suite|Unit)\b\.?",
    re.IGNORECASE,
)


def sanitize_public_text(text: str) -> str:
    """Redact phone numbers, emails, and exact street-number addresses from public text."""
    cleaned = EMAIL_PATTERN.sub("[redacted email]", text)
    cleaned = PHONE_PATTERN.sub("[redacted phone]", cleaned)
    cleaned = HOME_STREET_PATTERN.sub("[approximate area]", cleaned)
    return cleaned.strip()


def sanitize_public_address_label(label: str) -> str:
    """Strip leading house/unit numbers from public location labels."""
    cleaned = HOME_STREET_PATTERN.sub("Nearby Neighborhood Area", label)
    cleaned = re.sub(r"^\s*\d{1,5}\s+", "", cleaned).strip()
    return cleaned or "Approximate Public Area"


def fuzz_coordinates(lat: float, lng: float, seed_id: str, radius_meters: int = 150) -> tuple[float, float]:
    """Deterministically jitter coordinates within ~radius_meters for public privacy."""
    digest = hashlib.sha256(seed_id.encode("utf-8")).digest()
    angle = (int.from_bytes(digest[:4], "big") / 0xFFFFFFFF) * 2 * math.pi
    dist_ratio = 0.45 + (int.from_bytes(digest[4:8], "big") / 0xFFFFFFFF) * 0.55
    distance_m = radius_meters * dist_ratio

    delta_lat = (distance_m * math.cos(angle)) / 111_320.0
    cos_lat = max(0.1, math.cos(math.radians(lat)))
    delta_lng = (distance_m * math.sin(angle)) / (111_320.0 * cos_lat)

    return round(lat + delta_lat, 5), round(lng + delta_lng, 5)
