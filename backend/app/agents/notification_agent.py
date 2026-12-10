"""Stage 3 & 6: Notification Agent (privacy-safe, deduplicated alerts)."""

from __future__ import annotations

from app.agents.tools import NotificationTools
from app.services.matching_service import MatchRecord


class NotificationAgent:
    name = "notification_agent"

    def __init__(self, tools: NotificationTools | None = None) -> None:
        self._tools = tools or NotificationTools()

    def notify_match_discovered(self, match: MatchRecord, workflow_id: str) -> dict[str, bool]:
        """Alert both parties about a match without revealing contact info."""
        lost_sent = self._tools.send_deduplicated_notification(
            recipient_uid=match.lost_reporter_id,
            notif_type="match_found",
            title=f"Potential Match ({round(match.final_score)}/100): {match.found_title}",
            body=(
                f"A matching {match.category} report was found ~{match.distance_km:.2f} km away. "
                "Review the secure match page to accept or dismiss."
            ),
            related_path=f"/matches/{match.id}",
            dedup_key=f"match_discovered:{workflow_id}:{match.id}",
        )
        found_sent = self._tools.send_deduplicated_notification(
            recipient_uid=match.found_reporter_id,
            notif_type="match_found",
            title=f"Potential Owner Match ({round(match.final_score)}/100)",
            body=(
                "A lost report closely matches the item you reported found. "
                "No personal contact details have been shared."
            ),
            related_path=f"/matches/{match.id}",
            dedup_key=f"match_discovered:{workflow_id}:{match.id}",
        )
        return {"lost_notified": lost_sent, "found_notified": found_sent}

    def notify_human_approval_needed(
        self, finder_uid: str, workflow_id: str, item_title: str
    ) -> bool:
        return self._tools.send_deduplicated_notification(
            recipient_uid=finder_uid,
            notif_type="verification_update",
            title=f"Human Approval Required: {item_title}",
            body=(
                "A claimant submitted ownership verification answers. "
                "Review the advisory summary and approve or reject."
            ),
            related_path="/verification",
            dedup_key=f"approval_needed:{workflow_id}",
        )

    def notify_recovery_closed(
        self,
        claimant_uid: str,
        finder_uid: str,
        workflow_id: str,
        item_title: str,
    ) -> None:
        for uid in (claimant_uid, finder_uid):
            self._tools.send_deduplicated_notification(
                recipient_uid=uid,
                notif_type="recovery_update",
                title=f"Recovery Confirmed: {item_title}",
                body="Both parties confirmed handover. The reports have been closed as recovered.",
                related_path="/dashboard",
                dedup_key=f"recovery_closed:{workflow_id}",
            )
