"""Asynchronous AI enrichment pipeline coordinating Gemini, CLIP, and semantic text indexing."""

from __future__ import annotations

import asyncio
import logging

from app.core.firebase import get_firestore_client
from app.schemas.ai_schemas import ImageUnderstandingResult, ReportAIEnrichment
from app.schemas.report import PublicReportResponse
from app.services.gemini_service import GeminiService
from app.services.image_embedding_service import ImageEmbeddingService
from app.services.report_service import COLLECTION_BY_TYPE
from app.services.text_similarity_service import TextSimilarityService

logger = logging.getLogger(__name__)


async def enrich_report_async(
    report: PublicReportResponse,
    *,
    gemini: GeminiService | None = None,
    image_embedder: ImageEmbeddingService | None = None,
    text_similarity: TextSimilarityService | None = None,
) -> ReportAIEnrichment:
    """Run Gemini vision + normalization + CLIP/text embeddings without blocking report creation."""
    gemini_svc = gemini or GeminiService()
    img_svc = image_embedder or ImageEmbeddingService()
    txt_svc = text_similarity or TextSimilarityService()

    image_tasks = [gemini_svc.analyze_item_image(url) for url in report.image_urls[:3]]
    text_norm_task = gemini_svc.normalize_description(
        title=report.title,
        description=report.public_description,
        identifying_marks=report.identifying_marks,
        category_hint=report.category,
    )

    image_results: list[ImageUnderstandingResult] = []
    if image_tasks:
        raw_results = await asyncio.gather(*image_tasks, return_exceptions=True)
        for res in raw_results:
            if isinstance(res, ImageUnderstandingResult):
                image_results.append(res)
            else:
                logger.warning("Async image analysis failed for %s: %s", report.id, res)
                image_results.append(
                    ImageUnderstandingResult(
                        visual_description="Image analysis failed gracefully.",
                        is_fallback=True,
                    )
                )

    normalized_text = await text_norm_task

    has_image_embedding = False
    if report.image_urls:
        try:
            img_rec = await img_svc.index_report_image(report.id, report.image_urls[0])
            has_image_embedding = img_rec is not None
        except Exception as exc:  # noqa: BLE001
            logger.warning("CLIP indexing skipped for %s: %s", report.id, exc)

    # Cloud multimodal embedding fallback via Gemini Vision attributes when local CLIP is disabled
    if not has_image_embedding and any(not r.is_fallback for r in image_results):
        try:
            primary = next(r for r in image_results if not r.is_fallback)
            visual_caption = " ".join(
                part
                for part in [
                    primary.item_type or "",
                    primary.main_color or "",
                    primary.brand or "",
                    primary.shape_and_material or "",
                    " ".join(primary.distinctive_features),
                    primary.visual_description,
                ]
                if part
            ).strip()
            if visual_caption:
                from app.core.config import get_settings
                from app.schemas.ai_schemas import EmbeddingVectorRecord

                cloud_vec = await txt_svc.generate_text_embedding(visual_caption)
                if cloud_vec is not None:
                    settings = get_settings()
                    img_svc.save_embedding(
                        EmbeddingVectorRecord(
                            report_id=report.id,
                            modality="image",
                            model_name=f"gemini-vision+{settings.gemini_embedding_model}",
                            dimension=len(cloud_vec),
                            vector=cloud_vec,
                        )
                    )
                    has_image_embedding = True
        except Exception as exc:  # noqa: BLE001
            logger.warning("Cloud visual embedding fallback skipped for %s: %s", report.id, exc)

    has_text_embedding = False
    try:
        txt_rec = await txt_svc.index_report_text(
            report.id,
            normalized_text.normalized_summary or f"{report.title}. {report.public_description}",
        )
        has_text_embedding = txt_rec is not None
    except Exception as exc:  # noqa: BLE001
        logger.warning("Text embedding skipped for %s: %s", report.id, exc)

    any_fallback = normalized_text.is_fallback or any(r.is_fallback for r in image_results)
    status = "fallback" if any_fallback and not (has_image_embedding or has_text_embedding) else (
        "partial" if any_fallback else "completed"
    )

    enrichment = ReportAIEnrichment(
        report_id=report.id,
        image_analyses=image_results,
        normalized_text=normalized_text,
        has_image_embedding=has_image_embedding,
        has_text_embedding=has_text_embedding,
        status=status,
    )

    try:
        db = get_firestore_client()
        col = COLLECTION_BY_TYPE[report.type]
        db.collection(col).document(report.id).set(
            {"ai_enrichment": enrichment.model_dump()},
            merge=True,
        )
    except RuntimeError:
        logger.debug("Firestore unavailable; skipping AI enrichment persistence for %s.", report.id)

    return enrichment
