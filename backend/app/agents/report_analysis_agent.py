"""Stage 1: Report Analysis Agent."""

from __future__ import annotations

from app.agents.tools import ReportAnalysisTools
from app.schemas.ai_schemas import ReportAIEnrichment
from app.schemas.report import PublicReportResponse


class ReportAnalysisAgent:
    name = "report_analysis_agent"

    def __init__(self, tools: ReportAnalysisTools | None = None) -> None:
        self._tools = tools or ReportAnalysisTools()

    async def execute(self, report: PublicReportResponse) -> ReportAIEnrichment:
        return await self._tools.run_enrichment(report)
