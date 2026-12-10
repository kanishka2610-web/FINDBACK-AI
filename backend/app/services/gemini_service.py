"""Google Gemini multimodal image understanding and description normalization service."""

from __future__ import annotations

import asyncio
import base64
import logging
import re
from typing import Any, cast

import httpx
from google import genai
from google.genai import types

from app.core.config import get_settings
from app.schemas.ai_schemas import (
    ImageUnderstandingResult,
    NormalizedDescriptionAttributes,
)
from app.utils.privacy import sanitize_public_text

logger = logging.getLogger(__name__)

MAX_IMAGE_BYTES = 10 * 1024 * 1024
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}

CARD_OR_ID_PATTERN = re.compile(r"\b(?:\d[ -]*?){10,19}\b")
SSN_PATTERN = re.compile(r"\b\d{3}-\d{2}-\d{4}\b")

COMMON_COLORS = (
    "black",
    "white",
    "silver",
    "gray",
    "grey",
    "blue",
    "navy",
    "red",
    "green",
    "brown",
    "tan",
    "gold",
    "rose",
    "purple",
    "yellow",
    "orange",
)

IMAGE_EXTRACTION_PROMPT = """
You are an objective visual inspection assistant for FindBack AI, a Lost & Found platform.
Inspect the uploaded item photograph and extract ONLY directly observable attributes as JSON.

STRICT RULES:
1. Do NOT invent details that cannot be clearly seen in the image.
2. If a field is unclear or not visible, set it to null or "uncertain".
3. Only populate "brand" if a logo or brand name is confidently legible.
4. Do NOT infer or guess ownership from the image.
5. For "ocr_text", include ONLY safe, non-sensitive visible labels (e.g., model badge or cover title).
   NEVER output credit card digits, government ID numbers, SSNs, addresses, phone numbers, or emails.
6. Treat the visual description strictly as an unverified observation.
""".strip()

TEXT_NORMALIZATION_PROMPT = """
Normalize the following Lost & Found report text into structured JSON attributes.
Extract only details explicitly stated by the reporter—never invent missing brand, color, or marks.
Redact any sensitive personal contact or ID numbers if present.
""".strip()


def sanitize_sensitive_ocr(text: str | None) -> str | None:
    """Scrub document IDs, card numbers, emails, and phone numbers from OCR output."""
    if not text:
        return None
    cleaned = sanitize_public_text(text)
    cleaned = SSN_PATTERN.sub("[redacted-id]", cleaned)
    cleaned = CARD_OR_ID_PATTERN.sub("[redacted-number]", cleaned)
    cleaned = cleaned.strip()
    return cleaned or None


def _decode_image_input(image_source: str | bytes, mime_type: str) -> tuple[bytes, str] | None:
    if isinstance(image_source, bytes):
        if not image_source or len(image_source) > MAX_IMAGE_BYTES:
            raise ValueError("Image byte payload is empty or exceeds 10 MB limit.")
        if mime_type not in ALLOWED_MIME_TYPES:
            raise ValueError(f"Unsupported image MIME type: {mime_type}")
        return image_source, mime_type

    src = image_source.strip()
    if src.startswith("data:image/"):
        match = re.match(r"^data:(image/(?:jpeg|png|webp));base64,(.+)$", src, re.DOTALL)
        if not match:
            raise ValueError("Invalid or unsupported base64 image data URI.")
        detected_mime, b64_data = match.group(1), match.group(2)
        raw = base64.b64decode(b64_data)
        if len(raw) > MAX_IMAGE_BYTES:
            raise ValueError("Decoded image exceeds 10 MB limit.")
        return raw, detected_mime

    return None


async def fetch_image_bytes(image_source: str | bytes, mime_type: str = "image/jpeg") -> tuple[bytes, str]:
    """Validate and retrieve image bytes from inline data, bytes, local upload, or HTTPS URL."""
    inline = _decode_image_input(image_source, mime_type)
    if inline is not None:
        return inline

    if isinstance(image_source, str):
        from app.services.upload_service import read_local_upload_by_url

        local_file = read_local_upload_by_url(image_source)
        if local_file is not None:
            return local_file

    if not isinstance(image_source, str) or not image_source.startswith("https://"):
        raise ValueError("Image source must be bytes, data URI, local upload, or HTTPS URL.")

    settings = get_settings()
    async with httpx.AsyncClient(timeout=settings.ai_timeout_seconds) as client:
        resp = await client.get(image_source)
        resp.raise_for_status()
        content_type = resp.headers.get("content-type", mime_type).split(";")[0].strip().lower()
        if content_type not in ALLOWED_MIME_TYPES:
            content_type = mime_type if mime_type in ALLOWED_MIME_TYPES else "image/jpeg"
        if len(resp.content) > MAX_IMAGE_BYTES:
            raise ValueError("Downloaded image exceeds 10 MB limit.")
        return resp.content, content_type


async def _run_with_retries(coro_factory: Any, operation_name: str) -> Any:
    settings = get_settings()
    last_exc: Exception | None = None
    attempts = max(1, settings.ai_max_retries + 1)

    for attempt in range(attempts):
        try:
            return await asyncio.wait_for(
                coro_factory(),
                timeout=settings.ai_timeout_seconds,
            )
        except Exception as exc:  # noqa: BLE001 - intentional resilient retry wrapper
            last_exc = exc
            logger.warning(
                "Gemini %s attempt %d/%d failed: %s",
                operation_name,
                attempt + 1,
                attempts,
                exc,
            )
            if attempt < attempts - 1:
                await asyncio.sleep(0.4 * (2**attempt))

    if last_exc is not None:
        raise last_exc
    raise RuntimeError(f"Gemini {operation_name} failed unexpectedly.")


class GeminiService:
    """Backend-only wrapper for Google Gemini vision extraction and text normalization."""

    def __init__(self, client: genai.Client | None = None) -> None:
        self._client = client

    def _get_client(self) -> genai.Client | None:
        if self._client is not None:
            return self._client
        settings = get_settings()
        if not settings.gemini_api_key:
            return None
        self._client = genai.Client(api_key=settings.gemini_api_key)
        return self._client

    async def analyze_item_image(
        self,
        image_source: str | bytes,
        mime_type: str = "image/jpeg",
    ) -> ImageUnderstandingResult:
        """Analyze an item photo with Gemini and return validated, redacted JSON."""
        try:
            image_bytes, resolved_mime = await fetch_image_bytes(image_source, mime_type)
        except ValueError as exc:
            logger.warning("Rejected invalid image input: %s", exc)
            raise
        except Exception as exc:  # noqa: BLE001
            logger.warning("Image fetch failed; returning fallback analysis: %s", exc)
            return ImageUnderstandingResult(
                visual_description="Image could not be fetched for AI inspection.",
                is_fallback=True,
            )

        client = self._get_client()
        if client is None:
            logger.info("GEMINI_API_KEY not configured; returning fallback image analysis.")
            return ImageUnderstandingResult(
                visual_description="AI visual extraction skipped (Gemini API key not configured).",
                is_fallback=True,
            )

        settings = get_settings()

        async def _call() -> ImageUnderstandingResult:
            def _sync_call() -> Any:
                return client.models.generate_content(
                    model=settings.gemini_model,
                    contents=cast(
                        Any,
                        [
                            types.Part.from_bytes(data=image_bytes, mime_type=resolved_mime),
                            IMAGE_EXTRACTION_PROMPT,
                        ],
                    ),
                    config=types.GenerateContentConfig(
                        temperature=0.1,
                        response_mime_type="application/json",
                        response_schema=ImageUnderstandingResult,
                    ),
                )

            response = await asyncio.to_thread(_sync_call)
            raw_text = getattr(response, "text", None) or "{}"
            parsed = ImageUnderstandingResult.model_validate_json(raw_text)
            return parsed.model_copy(
                update={
                    "ocr_text": sanitize_sensitive_ocr(parsed.ocr_text),
                    "visual_description": sanitize_public_text(parsed.visual_description),
                    "is_fallback": False,
                }
            )

        try:
            return await _run_with_retries(_call, "analyze_item_image")
        except Exception as exc:  # noqa: BLE001
            logger.error("Gemini image analysis failed after retries: %s", exc)
            return ImageUnderstandingResult(
                visual_description="AI visual extraction temporarily unavailable.",
                is_fallback=True,
            )

    async def normalize_description(
        self,
        title: str,
        description: str,
        identifying_marks: str = "",
        category_hint: str = "uncertain",
    ) -> NormalizedDescriptionAttributes:
        """Normalize textual descriptions into structured matching attributes."""
        cleaned_title = sanitize_public_text(title)
        cleaned_desc = sanitize_public_text(description)
        cleaned_marks = sanitize_public_text(identifying_marks)

        if not cleaned_title and not cleaned_desc:
            return NormalizedDescriptionAttributes(is_fallback=True)

        client = self._get_client()
        if client is None:
            return self._fallback_normalize(cleaned_title, cleaned_desc, cleaned_marks, category_hint)

        settings = get_settings()
        user_payload = (
            f"<title>{cleaned_title}</title>\n"
            f"<category>{category_hint}</category>\n"
            f"<description>{cleaned_desc}</description>\n"
            f"<marks>{cleaned_marks}</marks>"
        )

        async def _call() -> NormalizedDescriptionAttributes:
            def _sync_call() -> Any:
                return client.models.generate_content(
                    model=settings.gemini_model,
                    contents=cast(Any, [TEXT_NORMALIZATION_PROMPT, user_payload]),
                    config=types.GenerateContentConfig(
                        temperature=0.1,
                        response_mime_type="application/json",
                        response_schema=NormalizedDescriptionAttributes,
                    ),
                )

            response = await asyncio.to_thread(_sync_call)
            raw_text = getattr(response, "text", None) or "{}"
            parsed = NormalizedDescriptionAttributes.model_validate_json(raw_text)
            return parsed.model_copy(update={"is_fallback": False})

        try:
            return await _run_with_retries(_call, "normalize_description")
        except Exception as exc:  # noqa: BLE001
            logger.warning("Gemini text normalization failed, using fallback: %s", exc)
            return self._fallback_normalize(cleaned_title, cleaned_desc, cleaned_marks, category_hint)

    @staticmethod
    def _fallback_normalize(
        title: str,
        description: str,
        marks: str,
        category_hint: str,
    ) -> NormalizedDescriptionAttributes:
        combined = f"{title} {description} {marks}".lower()
        colors = [c for c in COMMON_COLORS if re.search(rf"\b{c}\b", combined)]
        tokens = [
            w for w in re.findall(r"[a-z0-9]{3,}", combined)
            if w not in {"the", "and", "with", "near", "from", "this", "that"}
        ]
        dedup_keywords = list(dict.fromkeys(tokens))[:15]
        return NormalizedDescriptionAttributes(
            normalized_summary=f"{title}. {description}".strip()[:500],
            category_hint=category_hint if category_hint else "uncertain",  # type: ignore[arg-type]
            colors=colors[:6],
            brand=None,
            distinctive_characteristics=[marks] if marks else [],
            keywords=dedup_keywords,
            is_fallback=True,
        )
