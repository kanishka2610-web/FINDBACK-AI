"""CLIP image embedding generation, L2 normalization, vector storage, and cosine similarity."""

from __future__ import annotations

import asyncio
import importlib
import io
import logging
import threading
from typing import Any, Callable

import numpy as np
from PIL import Image

from app.core.config import get_settings
from app.core.firebase import get_firestore_client
from app.schemas.ai_schemas import EmbeddingVectorRecord
from app.services.gemini_service import fetch_image_bytes

logger = logging.getLogger(__name__)

EMBEDDINGS_COLLECTION = "ai_embeddings"


def normalize_embedding(vector: list[float] | np.ndarray) -> list[float]:
    """L2-normalize an embedding vector so cosine similarity equals dot product."""
    arr = np.asarray(vector, dtype=np.float32)
    if arr.ndim != 1 or arr.size == 0:
        raise ValueError("Embedding vector must be a non-empty 1D array.")
    norm = float(np.linalg.norm(arr))
    if norm <= 1e-12:
        raise ValueError("Cannot normalize a zero-norm embedding vector.")
    normalized = arr / norm
    return [round(float(x), 6) for x in normalized]


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    """Compute cosine similarity mapped cleanly into [0.0, 1.0] for matching."""
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    a = np.asarray(vec_a, dtype=np.float32)
    b = np.asarray(vec_b, dtype=np.float32)
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    if denom <= 1e-12:
        return 0.0
    raw_cos = float(np.dot(a, b) / denom)
    return round(max(0.0, min(1.0, raw_cos)), 4)


class VectorIndexStore:
    """Backend-managed embedding store backed by Cloud Firestore with in-memory cache."""

    def __init__(self) -> None:
        self._memory_cache: dict[str, EmbeddingVectorRecord] = {}
        self._lock = threading.Lock()

    def save(self, record: EmbeddingVectorRecord) -> None:
        key = f"{record.modality}:{record.report_id}"
        with self._lock:
            self._memory_cache[key] = record

        try:
            db = get_firestore_client()
            db.collection(EMBEDDINGS_COLLECTION).document(key).set(record.model_dump())
        except RuntimeError:
            # Firestore not initialized in offline test/dev mode; memory cache holds vector
            logger.debug("Firestore unavailable; stored %s in memory vector index.", key)

    def get(self, report_id: str, modality: str = "image") -> EmbeddingVectorRecord | None:
        key = f"{modality}:{report_id}"
        with self._lock:
            if key in self._memory_cache:
                return self._memory_cache[key]

        try:
            db = get_firestore_client()
            snap = db.collection(EMBEDDINGS_COLLECTION).document(key).get()
            if snap.exists and snap.to_dict():
                rec = EmbeddingVectorRecord(**(snap.to_dict() or {}))
                with self._lock:
                    self._memory_cache[key] = rec
                return rec
        except RuntimeError:
            pass
        return None


_default_vector_store = VectorIndexStore()


def get_default_vector_store() -> VectorIndexStore:
    """Return process-wide shared embedding store."""
    return _default_vector_store


class ImageEmbeddingService:
    """CLIP ViT-B/32 visual embedding service with retries, timeouts, and graceful fallback."""

    def __init__(
        self,
        vector_store: VectorIndexStore | None = None,
        encoder_fn: Callable[[Image.Image], list[float]] | None = None,
    ) -> None:
        self._store = vector_store or _default_vector_store
        self._encoder_fn = encoder_fn
        self._model: Any = None
        self._processor: Any = None
        self._model_lock = threading.Lock()

    def _load_clip_encoder(self) -> Callable[[Image.Image], list[float]] | None:
        if self._encoder_fn is not None:
            return self._encoder_fn

        settings = get_settings()
        if not settings.enable_local_clip:
            return None

        with self._model_lock:
            if self._model is None or self._processor is None:
                try:
                    transformers_mod = importlib.import_module("transformers")
                    torch_mod = importlib.import_module("torch")

                    self._processor = transformers_mod.CLIPProcessor.from_pretrained(settings.clip_model_name)
                    self._model = transformers_mod.CLIPModel.from_pretrained(settings.clip_model_name)
                    self._model.eval()
                    self._torch = torch_mod
                except Exception as exc:  # noqa: BLE001
                    logger.warning("Failed to load local CLIP model %s: %s", settings.clip_model_name, exc)
                    return None

        def _encode(img: Image.Image) -> list[float]:
            inputs = self._processor(images=img, return_tensors="pt")
            with self._torch.no_grad():
                features = self._model.get_image_features(**inputs)
            return features[0].cpu().numpy().tolist()

        return _encode

    async def generate_image_embedding(
        self,
        image_source: str | bytes,
        mime_type: str = "image/jpeg",
    ) -> list[float] | None:
        """Generate an L2-normalized CLIP embedding for an image, or None if unavailable."""
        encoder = self._load_clip_encoder()
        if encoder is None:
            logger.info("CLIP encoder unavailable or disabled; skipping image embedding.")
            return None

        try:
            raw_bytes, _ = await fetch_image_bytes(image_source, mime_type)
            pil_image = Image.open(io.BytesIO(raw_bytes)).convert("RGB")
        except Exception as exc:  # noqa: BLE001
            logger.warning("Could not decode image for CLIP embedding: %s", exc)
            return None

        settings = get_settings()
        try:
            raw_vec = await asyncio.wait_for(
                asyncio.to_thread(encoder, pil_image),
                timeout=settings.ai_timeout_seconds,
            )
            return normalize_embedding(raw_vec)
        except Exception as exc:  # noqa: BLE001
            logger.warning("CLIP embedding inference failed: %s", exc)
            return None

    async def index_report_image(
        self,
        report_id: str,
        image_source: str | bytes,
        mime_type: str = "image/jpeg",
        *,
        force_refresh: bool = False,
    ) -> EmbeddingVectorRecord | None:
        """Generate and store normalized CLIP image embedding, reusing cached vector when present."""
        if not force_refresh:
            cached = self._store.get(report_id, modality="image")
            if cached is not None:
                return cached

        vec = await self.generate_image_embedding(image_source, mime_type)
        if vec is None:
            return None

        settings = get_settings()
        record = EmbeddingVectorRecord(
            report_id=report_id,
            modality="image",
            model_name=settings.clip_model_name,
            dimension=len(vec),
            vector=vec,
        )
        self._store.save(record)
        return record

    def save_embedding(self, record: EmbeddingVectorRecord) -> None:
        """Persist an embedding vector record into the vector store."""
        self._store.save(record)

    def compare_reports(self, report_a_id: str, report_b_id: str) -> float:
        """Return cosine similarity between stored image embeddings of two reports."""
        rec_a = self._store.get(report_a_id, modality="image")
        rec_b = self._store.get(report_b_id, modality="image")
        if rec_a is None or rec_b is None:
            return 0.0
        return cosine_similarity(rec_a.vector, rec_b.vector)
