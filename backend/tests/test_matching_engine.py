from __future__ import annotations

from typing import Any
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import create_app
from app.services.image_embedding_service import (
    ImageEmbeddingService,
    VectorIndexStore,
)
from app.services.location_service import (
    calculate_distance_km,
    calculate_location_similarity,
)
from app.services.matching_service import (
    MatchingService,
    classify_match_score,
    compute_weighted_match_score,
)
from app.services.text_similarity_service import TextSimilarityService
from app.services.timestamp_service import calculate_timestamp_similarity


class FakeDocSnapshot:
    def __init__(self, doc_id: str, data: dict[str, Any] | None) -> None:
        self.id = doc_id
        self._data = data

    @property
    def exists(self) -> bool:
        return self._data is not None

    def to_dict(self) -> dict[str, Any] | None:
        return dict(self._data) if self._data is not None else None


class FakeDocumentRef:
    def __init__(self, store: dict[str, Any], doc_id: str) -> None:
        self._store = store
        self._doc_id = doc_id

    def get(self) -> FakeDocSnapshot:
        return FakeDocSnapshot(self._doc_id, self._store.get(self._doc_id))

    def set(self, data: dict[str, Any], merge: bool = False) -> None:
        if merge and self._doc_id in self._store:
            self._store[self._doc_id] = {**self._store[self._doc_id], **data}
        else:
            self._store[self._doc_id] = dict(data)


class FakeCollectionRef:
    def __init__(self, store: dict[str, Any]) -> None:
        self._store = store

    def document(self, doc_id: str) -> FakeDocumentRef:
        return FakeDocumentRef(self._store, doc_id)

    def stream(self) -> list[FakeDocSnapshot]:
        return [
            FakeDocSnapshot(k, v)
            for k, v in self._store.items()
            if "/" not in k and isinstance(v, dict)
        ]


class FakeFirestore:
    def __init__(self) -> None:
        self.collections: dict[str, dict[str, Any]] = {
            "users": {},
            "lost_reports": {},
            "found_reports": {},
            "matches": {},
            "audit_logs": {},
        }

    def collection(self, name: str) -> FakeCollectionRef:
        if name not in self.collections:
            self.collections[name] = {}
        return FakeCollectionRef(self.collections[name])


def test_weighted_formula_and_categories() -> None:
    score = compute_weighted_match_score(
        image_similarity=90.0,
        description_similarity=80.0,
        location_similarity=100.0,
        timestamp_similarity=60.0,
    )
    # 90*0.40 + 80*0.25 + 100*0.20 + 60*0.15 = 36 + 20 + 20 + 9 = 85.0
    assert score == 85.0
    assert classify_match_score(85.0) == "strong_potential_match"
    assert classify_match_score(74.0) == "good_potential_match"
    assert classify_match_score(55.0) == "possible_match"
    assert classify_match_score(49.9) == "below_threshold"


def test_location_distance_and_decay() -> None:
    dist_same = calculate_distance_km(37.7749, -122.4194, 37.7749, -122.4194)
    assert dist_same == 0.0
    _, sim_same = calculate_location_similarity(37.7749, -122.4194, 37.7749, -122.4194)
    assert sim_same == 100.0

    _, sim_near = calculate_location_similarity(37.7749, -122.4194, 37.7800, -122.4194, decay_scale_km=8.0)
    _, sim_far = calculate_location_similarity(37.7749, -122.4194, 37.8500, -122.4194, decay_scale_km=8.0)
    assert sim_near > sim_far > 0.0

    _, sim_out_of_range = calculate_location_similarity(37.7749, -122.4194, 39.0, -122.0, max_radius_km=50.0)
    assert sim_out_of_range == 0.0


def test_timestamp_handling_for_exact_and_unknown_times() -> None:
    sim_exact, delta, is_approx = calculate_timestamp_similarity(
        "2026-12-09T14:00:00Z",
        "2026-12-09T16:00:00Z",
    )
    assert is_approx is False
    assert delta == 2.0
    assert sim_exact > 95.0

    # Date-only string should be marked approximate and use day granularity (capped at 90)
    sim_date_only, _, approx_flag = calculate_timestamp_similarity(
        "2026-12-09",
        "2026-12-09T18:30:00Z",
    )
    assert approx_flag is True
    assert sim_date_only == 90.0

    # Unknown time flag should prevent exact hour penalty
    sim_unknown_flag, _, flag2 = calculate_timestamp_similarity(
        "2026-12-09T23:00:00Z",
        "2026-12-09T09:00:00Z",
        lost_time_unknown=True,
    )
    assert flag2 is True
    assert sim_unknown_flag == 90.0


def test_matching_rules_exclusion_prefilter_dedup_and_api() -> None:
    fake_db = FakeFirestore()
    store = VectorIndexStore()

    # Seed normalized embeddings for lost_1 & found_1 (same vector -> 100 image & text sim)
    from app.schemas.ai_schemas import EmbeddingVectorRecord

    store._memory_cache["image:lost_1"] = EmbeddingVectorRecord(
        report_id="lost_1", modality="image", model_name="clip", dimension=2, vector=[1.0, 0.0]
    )
    store._memory_cache["image:found_1"] = EmbeddingVectorRecord(
        report_id="found_1", modality="image", model_name="clip", dimension=2, vector=[1.0, 0.0]
    )
    store._memory_cache["text:lost_1"] = EmbeddingVectorRecord(
        report_id="lost_1", modality="text", model_name="embed", dimension=2, vector=[1.0, 0.0]
    )
    store._memory_cache["text:found_1"] = EmbeddingVectorRecord(
        report_id="found_1", modality="text", model_name="embed", dimension=2, vector=[1.0, 0.0]
    )

    fake_db.collections["lost_reports"]["lost_1"] = {
        "id": "lost_1",
        "type": "lost",
        "reporter_id": "u_lost",
        "title": "Black Sony Headphones",
        "category": "electronics",
        "public_description": "Black Sony headphones in gray case",
        "identifying_marks": "Silver hinge scratch",
        "event_timestamp": "2026-12-09T14:00:00Z",
        "location": {"lat": 37.7749, "lng": -122.4194, "address_label": "Civic Center"},
        "status": "open",
    }
    fake_db.collections["found_reports"]["found_1"] = {
        "id": "found_1",
        "type": "found",
        "reporter_id": "u_found",
        "title": "Sony Over-Ear Headphones",
        "category": "electronics",
        "public_description": "Black Sony headphones with gray carrying case",
        "identifying_marks": "Minor scratch on hinge",
        "event_timestamp": "2026-12-09T15:00:00Z",
        "location": {"lat": 37.7752, "lng": -122.4190, "address_label": "Main Library"},
        "status": "open",
    }
    # Excluded: recovered report, different category, and far away report
    fake_db.collections["found_reports"]["found_recovered"] = {
        **fake_db.collections["found_reports"]["found_1"],
        "id": "found_recovered",
        "status": "recovered",
    }
    fake_db.collections["found_reports"]["found_wrong_cat"] = {
        **fake_db.collections["found_reports"]["found_1"],
        "id": "found_wrong_cat",
        "category": "wallets",
    }
    fake_db.collections["found_reports"]["found_far"] = {
        **fake_db.collections["found_reports"]["found_1"],
        "id": "found_far",
        "location": {"lat": 34.0522, "lng": -118.2437, "address_label": "Los Angeles"},
    }

    with patch("app.services.matching_service.get_firestore_client", return_value=fake_db):
        svc = MatchingService(
            image_embedder=ImageEmbeddingService(vector_store=store),
            text_similarity=TextSimilarityService(vector_store=store),
        )
        matches = svc.run_matching_for_report("lost_1")
        # Running twice should update deterministic record, never create duplicate rows
        matches_again = svc.run_matching_for_report("lost_1")

    assert len(matches) == 1
    assert len(matches_again) == 1
    assert len(fake_db.collections["matches"]) == 1
    m = matches[0]
    assert m.id == "mat_lost_1_found_1"
    assert m.final_score >= 95.0
    assert m.match_category == "strong_potential_match"
    assert "does NOT represent probability of ownership" in m.disclaimer
    assert len(m.match_reasons) >= 3

    # Test API routes (/api/matches, /api/matches/{match_id})
    app = create_app()
    with (
        patch("app.core.firebase.init_firebase_admin", return_value=None),
        patch("app.core.security.get_firestore_client", return_value=fake_db),
        patch("app.services.matching_service.get_firestore_client", return_value=fake_db),
        patch("app.services.report_service.get_firestore_client", return_value=fake_db),
        patch(
            "app.core.security.verify_firebase_id_token",
            return_value={"uid": "u_lost", "email": "lost@findback.ai"},
        ),
    ):
        with TestClient(app) as tc:
            list_res = tc.get("/api/matches", headers={"Authorization": "Bearer tok"})
            assert list_res.status_code == 200
            assert list_res.json()["data"]["total"] == 1

            detail_res = tc.get(
                "/api/matches/mat_lost_1_found_1",
                headers={"Authorization": "Bearer tok"},
            )
            assert detail_res.status_code == 200
            assert detail_res.json()["data"]["final_score"] >= 95.0


def test_gemini_visual_similarity_fallback_and_batch_hydrated_matches() -> None:
    fake_db = FakeFirestore()
    store = VectorIndexStore()

    fake_db.collections["lost_reports"]["lost_gv"] = {
        "id": "lost_gv",
        "type": "lost",
        "reporter_id": "u_lost",
        "title": "Black Sony Headphones",
        "category": "electronics",
        "public_description": "Over-ear headphones lost near library.",
        "identifying_marks": "Silver hinge scratch",
        "event_timestamp": "2026-12-09T14:00:00Z",
        "location": {"lat": 37.7749, "lng": -122.4194, "address_label": "Civic Center"},
        "status": "open",
        "has_private_clues": True,
        "ai_enrichment": {
            "image_analyses": [
                {
                    "predicted_category": "electronics",
                    "item_type": "wireless over-ear headphones",
                    "main_color": "black",
                    "brand": "Sony",
                    "distinctive_features": ["silver hinge scratch", "padded earcups"],
                    "shape_and_material": "matte black plastic and leatherette",
                    "visual_description": "Black Sony over-ear headphones with silver hinge scratch",
                    "is_fallback": False,
                }
            ]
        },
    }
    fake_db.collections["found_reports"]["found_gv"] = {
        "id": "found_gv",
        "type": "found",
        "reporter_id": "u_found",
        "title": "Found Sony Wireless Headphones",
        "category": "electronics",
        "public_description": "Found black headphones on library desk.",
        "identifying_marks": "Small scratch on hinge",
        "event_timestamp": "2026-12-09T15:00:00Z",
        "location": {"lat": 37.7751, "lng": -122.4191, "address_label": "Main Library"},
        "status": "open",
        "has_private_clues": True,
        "ai_enrichment": {
            "image_analyses": [
                {
                    "predicted_category": "electronics",
                    "item_type": "wireless over-ear headphones",
                    "main_color": "black",
                    "brand": "Sony",
                    "distinctive_features": ["silver hinge scratch", "gray case"],
                    "shape_and_material": "matte black plastic and leatherette",
                    "visual_description": "Black Sony over-ear headphones beside gray case",
                    "is_fallback": False,
                }
            ]
        },
    }

    with patch("app.services.matching_service.get_firestore_client", return_value=fake_db):
        svc = MatchingService(
            image_embedder=ImageEmbeddingService(vector_store=store),
            text_similarity=TextSimilarityService(vector_store=store),
        )
        matches = svc.run_matching_for_report("lost_gv")

    assert len(matches) == 1
    m = matches[0]
    assert m.scores.image_similarity >= 65.0
    assert any("Gemini Vision" in reason for reason in m.match_reasons)

    app = create_app()
    with (
        patch("app.core.firebase.init_firebase_admin", return_value=None),
        patch("app.core.security.get_firestore_client", return_value=fake_db),
        patch("app.services.matching_service.get_firestore_client", return_value=fake_db),
        patch("app.services.report_service.get_firestore_client", return_value=fake_db),
        patch(
            "app.core.security.verify_firebase_id_token",
            return_value={"uid": "u_lost", "email": "lost@findback.ai"},
        ),
    ):
        with TestClient(app) as tc:
            hydrated = tc.get(
                "/api/matches?include_reports=true",
                headers={"Authorization": "Bearer tok"},
            )
            assert hydrated.status_code == 200
            row = hydrated.json()["data"]["items"][0]
            assert row["lost_report"]["id"] == "lost_gv"
            assert row["found_report"]["id"] == "found_gv"
            assert row["found_report"]["private_clues"] is None
