"""Semantic text embedding similarity and multimodal 8-signal feature matching."""

from __future__ import annotations

import asyncio
import logging
import re
from typing import Any

from google import genai

from app.core.config import get_settings
from app.schemas.ai_schemas import (
    EmbeddingVectorRecord,
    MatchFeatureBreakdown,
    NormalizedDescriptionAttributes,
)
from app.services.image_embedding_service import (
    VectorIndexStore,
    cosine_similarity,
    get_default_vector_store,
    normalize_embedding,
)
from app.utils.geo import (
    geographic_proximity_score,
    haversine_km,
    timestamp_proximity_score,
)

logger = logging.getLogger(__name__)


def _token_jaccard(tokens_a: set[str], tokens_b: set[str]) -> float:
    if not tokens_a or not tokens_b:
        return 0.0
    inter = len(tokens_a & tokens_b)
    union = len(tokens_a | tokens_b)
    return round(inter / union, 4) if union > 0 else 0.0


def _tokenize(text: str) -> set[str]:
    return {
        tok
        for tok in re.findall(r"[a-z0-9]{3,}", text.lower())
        if tok not in {"the", "and", "with", "near", "from", "for", "this", "that"}
    }


class TextSimilarityService:
    """Generates semantic text embeddings (Gemini embedding model) + multi-signal matching."""

    def __init__(
        self,
        vector_store: VectorIndexStore | None = None,
        client: genai.Client | None = None,
    ) -> None:
        self._store = vector_store or get_default_vector_store()
        self._client = client

    def _get_client(self) -> genai.Client | None:
        if self._client is not None:
            return self._client
        settings = get_settings()
        if not settings.gemini_api_key:
            return None
        self._client = genai.Client(api_key=settings.gemini_api_key)
        return self._client

    async def generate_text_embedding(self, text: str) -> list[float] | None:
        """Compute L2-normalized semantic text embedding via Gemini embedding API."""
        cleaned = text.strip()
        if not cleaned:
            return None

        client = self._get_client()
        if client is None:
            return None

        settings = get_settings()
        attempts = max(1, settings.ai_max_retries + 1)
        for attempt in range(attempts):
            try:
                def _sync_embed() -> Any:
                    return client.models.embed_content(
                        model=settings.gemini_embedding_model,
                        contents=cleaned,
                    )

                res = await asyncio.wait_for(
                    asyncio.to_thread(_sync_embed),
                    timeout=settings.ai_timeout_seconds,
                )
                embeddings = getattr(res, "embeddings", None) or []
                if embeddings and getattr(embeddings[0], "values", None):
                    return normalize_embedding(list(embeddings[0].values))
                return None
            except Exception as exc:  # noqa: BLE001
                logger.warning(
                    "Text embedding attempt %d/%d failed: %s",
                    attempt + 1,
                    attempts,
                    exc,
                )
                if attempt < attempts - 1:
                    await asyncio.sleep(0.3 * (2**attempt))

        return None

    async def index_report_text(
        self,
        report_id: str,
        normalized_text: str,
        *,
        force_refresh: bool = False,
    ) -> EmbeddingVectorRecord | None:
        if not force_refresh:
            cached = self._store.get(report_id, modality="text")
            if cached is not None:
                return cached

        vec = await self.generate_text_embedding(normalized_text)
        if vec is None:
            return None

        settings = get_settings()
        record = EmbeddingVectorRecord(
            report_id=report_id,
            modality="text",
            model_name=settings.gemini_embedding_model,
            dimension=len(vec),
            vector=vec,
        )
        self._store.save(record)
        return record

    def compare_text(
        self,
        report_a_id: str,
        report_b_id: str,
        fallback_text_a: str = "",
        fallback_text_b: str = "",
    ) -> float:
        """Use embedding cosine similarity when indexed; fall back to lexical Jaccard."""
        rec_a = self._store.get(report_a_id, modality="text")
        rec_b = self._store.get(report_b_id, modality="text")
        if rec_a is not None and rec_b is not None:
            return cosine_similarity(rec_a.vector, rec_b.vector)
        return _token_jaccard(_tokenize(fallback_text_a), _tokenize(fallback_text_b))

    def score_report_pair(
        self,
        *,
        lost_id: str,
        found_id: str,
        lost_category: str,
        found_category: str,
        lost_text: str,
        found_text: str,
        lost_attrs: NormalizedDescriptionAttributes | None,
        found_attrs: NormalizedDescriptionAttributes | None,
        lost_timestamp: str,
        found_timestamp: str,
        lost_lat: float,
        lost_lng: float,
        found_lat: float,
        found_lng: float,
        image_similarity_override: float | None = None,
    ) -> MatchFeatureBreakdown:
        """Compute all 8 matching signals and weighted overall score."""
        # 1. Image similarity (CLIP)
        if image_similarity_override is not None:
            img_sim = max(0.0, min(1.0, image_similarity_override))
        else:
            rec_a = self._store.get(lost_id, modality="image")
            rec_b = self._store.get(found_id, modality="image")
            img_sim = (
                cosine_similarity(rec_a.vector, rec_b.vector)
                if (rec_a is not None and rec_b is not None)
                else 0.0
            )

        # 2. Text similarity (semantic embedding or lexical fallback)
        txt_sim = self.compare_text(lost_id, found_id, lost_text, found_text)

        # 3. Category match
        cat_match = 1.0 if lost_category == found_category else 0.0

        # 4. Color match
        colors_a = {c.lower() for c in (lost_attrs.colors if lost_attrs else [])}
        colors_b = {c.lower() for c in (found_attrs.colors if found_attrs else [])}
        color_match = _token_jaccard(colors_a, colors_b)

        # 5. Brand match
        brand_a = (lost_attrs.brand or "").strip().lower() if lost_attrs else ""
        brand_b = (found_attrs.brand or "").strip().lower() if found_attrs else ""
        brand_match = 1.0 if (brand_a and brand_b and brand_a == brand_b) else 0.0

        # 6. Distinctive characteristics overlap
        marks_a = _tokenize(" ".join(lost_attrs.distinctive_characteristics) if lost_attrs else lost_text)
        marks_b = _tokenize(" ".join(found_attrs.distinctive_characteristics) if found_attrs else found_text)
        distinctive_match = _token_jaccard(marks_a, marks_b)

        # 7. Timestamp proximity
        time_prox = timestamp_proximity_score(lost_timestamp, found_timestamp)

        # 8. Geographic distance & proximity
        dist_km = haversine_km(lost_lat, lost_lng, found_lat, found_lng)
        geo_prox = geographic_proximity_score(dist_km)

        # Weighted fusion (redistribute image weight if no visual embeddings available)
        if img_sim > 0.0:
            overall = (
                0.34 * img_sim
                + 0.22 * txt_sim
                + 0.10 * cat_match
                + 0.08 * color_match
                + 0.06 * brand_match
                + 0.06 * distinctive_match
                + 0.06 * time_prox
                + 0.08 * geo_prox
            )
        else:
            overall = (
                0.38 * txt_sim
                + 0.16 * cat_match
                + 0.12 * color_match
                + 0.08 * brand_match
                + 0.10 * distinctive_match
                + 0.07 * time_prox
                + 0.09 * geo_prox
            )

        return MatchFeatureBreakdown(
            image_similarity=round(img_sim, 4),
            text_similarity=round(txt_sim, 4),
            category_match=round(cat_match, 4),
            color_match=round(color_match, 4),
            brand_match=round(brand_match, 4),
            distinctive_match=round(distinctive_match, 4),
            timestamp_proximity=round(time_prox, 4),
            geographic_distance_km=dist_km,
            geographic_proximity=round(geo_prox, 4),
            overall_score=round(max(0.0, min(1.0, overall)), 4),
        )
