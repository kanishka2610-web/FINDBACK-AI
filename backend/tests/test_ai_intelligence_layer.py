from __future__ import annotations

import asyncio
import base64
import io
import json
import math
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from PIL import Image

from app.schemas.ai_schemas import (
    ImageUnderstandingResult,
    NormalizedDescriptionAttributes,
)
from app.schemas.report import PublicLocation, PublicReportResponse
from app.services.ai_pipeline import enrich_report_async
from app.services.gemini_service import (
    GeminiService,
    sanitize_sensitive_ocr,
)
from app.services.image_embedding_service import (
    ImageEmbeddingService,
    VectorIndexStore,
    cosine_similarity,
    normalize_embedding,
)
from app.services.text_similarity_service import TextSimilarityService


def _make_sample_png_data_uri() -> str:
    img = Image.new("RGB", (32, 32), color=(20, 40, 180))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def test_sanitize_sensitive_ocr_scrubs_ids_cards_and_contact_info() -> None:
    raw = "Card 4111-2222-3333-4444 SSN 123-45-6789 call 555-867-5309 owner@test.com SONY WH1000"
    cleaned = sanitize_sensitive_ocr(raw)
    assert cleaned is not None
    assert "4111" not in cleaned
    assert "123-45-6789" not in cleaned
    assert "555-867-5309" not in cleaned
    assert "owner@test.com" not in cleaned
    assert "SONY WH1000" in cleaned


def test_gemini_image_understanding_validates_schema_and_redacts_ocr() -> None:
    payload = {
        "predicted_category": "electronics",
        "item_type": "over-ear wireless headphones",
        "main_color": "black",
        "brand": "Sony",
        "distinctive_features": ["silver scratch on left hinge", "gray carrying case"],
        "shape_and_material": "oval matte plastic and padded leatherette",
        "ocr_text": "WH-1000XM5 Serial 998877665544 owner@test.com",
        "visual_description": "Black over-ear headphones resting beside a gray fabric case.",
    }
    mock_client = MagicMock()
    mock_client.models.generate_content.return_value = SimpleNamespace(
        text=json.dumps(payload)
    )

    service = GeminiService(client=mock_client)
    with patch("app.services.gemini_service.get_settings") as mock_settings:
        mock_settings.return_value = SimpleNamespace(
            gemini_api_key="test-key",
            gemini_model="gemini-2.5-flash",
            ai_timeout_seconds=5.0,
            ai_max_retries=1,
        )
        result = asyncio.run(service.analyze_item_image(_make_sample_png_data_uri()))

    assert isinstance(result, ImageUnderstandingResult)
    assert result.predicted_category == "electronics"
    assert result.brand == "Sony"
    assert result.is_fallback is False
    assert result.ocr_text is not None
    assert "998877665544" not in result.ocr_text
    assert "owner@test.com" not in result.ocr_text


def test_gemini_retries_and_falls_back_gracefully_on_failure() -> None:
    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = TimeoutError("Gemini API timeout")

    service = GeminiService(client=mock_client)
    with patch("app.services.gemini_service.get_settings") as mock_settings:
        mock_settings.return_value = SimpleNamespace(
            gemini_api_key="test-key",
            gemini_model="gemini-2.5-flash",
            ai_timeout_seconds=1.0,
            ai_max_retries=1,
        )
        result = asyncio.run(service.analyze_item_image(_make_sample_png_data_uri()))

    assert mock_client.models.generate_content.call_count == 2
    assert result.is_fallback is True
    assert result.predicted_category == "uncertain"


def test_gemini_rejects_invalid_mime_type() -> None:
    service = GeminiService()
    with pytest.raises(ValueError, match="Unsupported image MIME type"):
        asyncio.run(service.analyze_item_image(b"abc", mime_type="application/pdf"))


def test_clip_embedding_normalization_vector_store_and_cosine_similarity() -> None:
    norm_vec = normalize_embedding([3.0, 4.0, 0.0])
    assert math.isclose(math.sqrt(sum(v * v for v in norm_vec)), 1.0, rel_tol=1e-4)
    assert cosine_similarity(norm_vec, norm_vec) == pytest.approx(1.0, abs=1e-4)
    assert cosine_similarity([1.0, 0.0], [0.0, 1.0]) == 0.0

    store = VectorIndexStore()

    def fake_clip_encoder(img: Image.Image) -> list[float]:
        pixel = img.convert("RGB").getpixel((0, 0))
        assert isinstance(pixel, tuple)
        return [float(pixel[0]) + 1.0, float(pixel[1]) + 1.0, float(pixel[2]) + 1.0]

    embedder = ImageEmbeddingService(vector_store=store, encoder_fn=fake_clip_encoder)
    sample_uri = _make_sample_png_data_uri()

    with patch("app.services.image_embedding_service.get_firestore_client", side_effect=RuntimeError("offline")):
        rec_a = asyncio.run(embedder.index_report_image("lost_1", sample_uri))
        rec_b = asyncio.run(embedder.index_report_image("found_1", sample_uri))

    assert rec_a is not None and rec_b is not None
    assert rec_a.dimension == 3
    assert embedder.compare_reports("lost_1", "found_1") == pytest.approx(1.0, abs=1e-4)


def test_text_similarity_and_8_feature_breakdown() -> None:
    store = VectorIndexStore()
    mock_client = MagicMock()
    mock_client.models.embed_content.side_effect = [
        SimpleNamespace(embeddings=[SimpleNamespace(values=[0.8, 0.6, 0.0])]),
        SimpleNamespace(embeddings=[SimpleNamespace(values=[0.8, 0.6, 0.0])]),
    ]

    txt_service = TextSimilarityService(vector_store=store, client=mock_client)
    with (
        patch("app.services.text_similarity_service.get_settings") as mock_settings,
        patch("app.services.image_embedding_service.get_firestore_client", side_effect=RuntimeError("offline")),
    ):
        mock_settings.return_value = SimpleNamespace(
            gemini_api_key="test-key",
            gemini_embedding_model="text-embedding-004",
            ai_timeout_seconds=5.0,
            ai_max_retries=0,
        )
        asyncio.run(txt_service.index_report_text("lost_9", "Black Sony headphones in gray case"))
        asyncio.run(txt_service.index_report_text("found_9", "Black Sony over-ear headphones gray case"))

    lost_attrs = NormalizedDescriptionAttributes(
        normalized_summary="Black Sony headphones",
        category_hint="electronics",
        colors=["black", "gray"],
        brand="Sony",
        distinctive_characteristics=["silver scratch on left hinge"],
        keywords=["sony", "headphones"],
    )
    found_attrs = NormalizedDescriptionAttributes(
        normalized_summary="Black Sony headphones",
        category_hint="electronics",
        colors=["black"],
        brand="Sony",
        distinctive_characteristics=["scratch on left hinge"],
        keywords=["sony", "headphones"],
    )

    breakdown = txt_service.score_report_pair(
        lost_id="lost_9",
        found_id="found_9",
        lost_category="electronics",
        found_category="electronics",
        lost_text="Black Sony headphones",
        found_text="Black Sony headphones",
        lost_attrs=lost_attrs,
        found_attrs=found_attrs,
        lost_timestamp="2026-12-09T14:00:00Z",
        found_timestamp="2026-12-09T16:00:00Z",
        lost_lat=37.7749,
        lost_lng=-122.4194,
        found_lat=37.7755,
        found_lng=-122.4190,
        image_similarity_override=0.92,
    )

    assert breakdown.image_similarity == 0.92
    assert breakdown.text_similarity == pytest.approx(1.0, abs=1e-4)
    assert breakdown.category_match == 1.0
    assert breakdown.brand_match == 1.0
    assert breakdown.color_match == 0.5
    assert breakdown.geographic_distance_km < 0.2
    assert breakdown.overall_score > 0.85


def test_async_enrichment_pipeline_succeeds_gracefully_when_ai_unavailable() -> None:
    report = PublicReportResponse(
        id="lost_fallback_1",
        type="lost",
        reporter_id="u1",
        reporter_display_name="Alex",
        title="Navy Backpack",
        category="bags",
        public_description="Navy canvas backpack lost near transit station.",
        identifying_marks="Enamel pin on side pocket",
        event_timestamp="2026-12-09T12:00:00Z",
        location=PublicLocation(lat=37.77, lng=-122.41, address_label="Civic Center"),
        image_urls=[_make_sample_png_data_uri()],
        status="open",
        has_private_clues=True,
        created_at="2026-12-09T12:10:00Z",
        updated_at="2026-12-09T12:10:00Z",
    )

    with (
        patch("app.services.gemini_service.get_settings") as mock_gem_settings,
        patch("app.services.image_embedding_service.get_settings") as mock_clip_settings,
        patch("app.services.text_similarity_service.get_settings") as mock_txt_settings,
        patch("app.services.ai_pipeline.get_firestore_client", side_effect=RuntimeError("offline")),
    ):
        cfg = SimpleNamespace(
            gemini_api_key="",
            gemini_model="gemini-2.5-flash",
            gemini_embedding_model="text-embedding-004",
            clip_model_name="openai/clip-vit-base-patch32",
            enable_local_clip=False,
            ai_timeout_seconds=2.0,
            ai_max_retries=0,
        )
        mock_gem_settings.return_value = cfg
        mock_clip_settings.return_value = cfg
        mock_txt_settings.return_value = cfg

        enrichment = asyncio.run(enrich_report_async(report))

    assert enrichment.report_id == "lost_fallback_1"
    assert enrichment.status == "fallback"
    assert len(enrichment.image_analyses) == 1
    assert enrichment.image_analyses[0].is_fallback is True
    assert enrichment.normalized_text is not None
    assert "navy" in enrichment.normalized_text.colors
