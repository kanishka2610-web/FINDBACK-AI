"""Pydantic v2 schemas for Gemini vision understanding, embeddings, and matching features."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.report import ItemCategory

PredictedCategory = ItemCategory | Literal["uncertain"]


class ImageUnderstandingResult(BaseModel):
    """Structured extraction from an uploaded item photograph via Google Gemini."""

    model_config = ConfigDict(extra="ignore")

    predicted_category: PredictedCategory = "uncertain"
    item_type: str = Field(default="uncertain", max_length=120)
    main_color: str | None = Field(default=None, max_length=64)
    brand: str | None = Field(default=None, max_length=80)
    distinctive_features: list[str] = Field(default_factory=list, max_length=12)
    shape_and_material: str | None = Field(default=None, max_length=160)
    ocr_text: str | None = Field(default=None, max_length=300)
    visual_description: str = Field(default="Visual analysis unavailable.", max_length=600)
    confidence_note: str = Field(
        default="AI-extracted attributes are unverified hints and never establish ownership."
    )
    is_fallback: bool = False

    @field_validator("main_color", "brand", "shape_and_material", "ocr_text", mode="before")
    @classmethod
    def normalize_blank_to_none(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value


class NormalizedDescriptionAttributes(BaseModel):
    """Structured semantic attributes normalized from textual report descriptions."""

    model_config = ConfigDict(extra="ignore")

    normalized_summary: str = Field(default="", max_length=500)
    category_hint: PredictedCategory = "uncertain"
    colors: list[str] = Field(default_factory=list, max_length=8)
    brand: str | None = Field(default=None, max_length=80)
    distinctive_characteristics: list[str] = Field(default_factory=list, max_length=12)
    keywords: list[str] = Field(default_factory=list, max_length=20)
    is_fallback: bool = False


class EmbeddingVectorRecord(BaseModel):
    """L2-normalized dense embedding persisted in the backend vector store."""

    report_id: str
    modality: Literal["image", "text"]
    model_name: str
    dimension: int = Field(..., ge=1)
    vector: list[float] = Field(..., min_length=1)


class MatchFeatureBreakdown(BaseModel):
    """Full 8-signal feature comparison between a lost and found report."""

    image_similarity: float = Field(default=0.0, ge=0.0, le=1.0)
    text_similarity: float = Field(default=0.0, ge=0.0, le=1.0)
    category_match: float = Field(default=0.0, ge=0.0, le=1.0)
    color_match: float = Field(default=0.0, ge=0.0, le=1.0)
    brand_match: float = Field(default=0.0, ge=0.0, le=1.0)
    distinctive_match: float = Field(default=0.0, ge=0.0, le=1.0)
    timestamp_proximity: float = Field(default=0.0, ge=0.0, le=1.0)
    geographic_distance_km: float = Field(default=0.0, ge=0.0)
    geographic_proximity: float = Field(default=0.0, ge=0.0, le=1.0)
    overall_score: float = Field(default=0.0, ge=0.0, le=1.0)


class ReportAIEnrichment(BaseModel):
    """Combined AI extraction summary persisted for a report (public-safe only)."""

    report_id: str
    image_analyses: list[ImageUnderstandingResult] = Field(default_factory=list)
    normalized_text: NormalizedDescriptionAttributes | None = None
    has_image_embedding: bool = False
    has_text_embedding: bool = False
    status: Literal["completed", "partial", "fallback"] = "completed"
