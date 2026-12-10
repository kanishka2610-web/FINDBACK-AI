"""Stage 2: Match Discovery Agent."""

from __future__ import annotations

from app.agents.tools import MatchDiscoveryTools
from app.services.matching_service import MatchRecord


class MatchDiscoveryAgent:
    name = "match_discovery_agent"

    def __init__(self, tools: MatchDiscoveryTools | None = None) -> None:
        self._tools = tools or MatchDiscoveryTools()

    def execute(self, report_id: str, min_score: float = 50.0) -> list[MatchRecord]:
        return self._tools.find_candidates(report_id, min_score=min_score)
