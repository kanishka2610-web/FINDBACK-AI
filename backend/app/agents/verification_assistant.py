"""Stage 4: Verification Assistant (generates non-leading questions & advisory scores only)."""

from __future__ import annotations

import re
from typing import Any

from app.agents.tools import VerificationTools


def _tokenize(text: str) -> set[str]:
    return {
        tok
        for tok in re.findall(r"[a-z0-9]{2,}", text.lower())
        if tok not in {"the", "and", "with", "has", "was", "are", "for"}
    }


class VerificationAssistant:
    """
    Generates non-leading challenge questions from finder private clues and computes
    an advisory alignment score for human approval.

    NEVER decides final ownership or approves recovery automatically.
    """

    name = "verification_assistant"

    def __init__(self, tools: VerificationTools | None = None) -> None:
        self._tools = tools or VerificationTools()

    def build_questions(self, found_report_id: str) -> list[dict[str, str]]:
        """Create non-leading questions without exposing expected clue values."""
        clues = self._tools.read_finder_private_clues(found_report_id)
        if not clues:
            return [
                {
                    "id": "q_general_1",
                    "category": "distinctive_mark",
                    "question_text": "Describe a specific hidden mark, engraving, or accessory inside the item not visible in public photos.",
                },
                {
                    "id": "q_general_2",
                    "category": "contents",
                    "question_text": "List any personal contents, serial suffix, or custom modification associated with this item.",
                },
            ]

        questions: list[dict[str, str]] = []
        for idx, clue in enumerate(clues[:4], start=1):
            label = clue.get("label") or "identifying detail"
            questions.append(
                {
                    "id": clue.get("id") or f"q_{idx}",
                    "category": "private_clue",
                    "question_text": (
                        f"Regarding '{label}', please describe the exact detail that is not publicly listed."
                    ),
                }
            )
        return questions

    def evaluate_advisory(
        self,
        found_report_id: str,
        answers: list[dict[str, str]],
    ) -> dict[str, Any]:
        """
        Compare claimant answers against protected clues to produce an ADVISORY score (0-100).
        Human approval (finder or admin) remains mandatory regardless of score.
        """
        clues = self._tools.read_finder_private_clues(found_report_id)
        answer_by_id = {a.get("question_id", ""): a.get("response", "") for a in answers}

        if not clues:
            non_empty = sum(1 for a in answers if len(a.get("response", "").strip()) >= 4)
            advisory = round(min(75.0, non_empty * 35.0), 2)
            return {
                "advisory_score": advisory,
                "human_approval_required": True,
                "advisory_summary": (
                    "No structured finder clues stored; claimant responses forwarded for mandatory human review."
                ),
            }

        per_clue_scores: list[float] = []
        for clue in clues[:4]:
            cid = clue.get("id", "")
            expected_tokens = _tokenize(clue.get("value", ""))
            response_text = answer_by_id.get(cid) or " ".join(answer_by_id.values())
            resp_tokens = _tokenize(response_text)
            if not expected_tokens or not resp_tokens:
                per_clue_scores.append(0.0)
                continue
            overlap = len(expected_tokens & resp_tokens) / len(expected_tokens)
            per_clue_scores.append(min(1.0, overlap))

        avg_score = sum(per_clue_scores) / max(1, len(per_clue_scores))
        advisory_pct = round(avg_score * 100.0, 2)
        return {
            "advisory_score": advisory_pct,
            "human_approval_required": True,
            "advisory_summary": (
                f"Advisory semantic alignment: {advisory_pct:.0f}/100 across {len(clues[:4])} private clue(s). "
                "Awaiting mandatory human approval by finder or administrator."
            ),
        }
