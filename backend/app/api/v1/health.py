"""Health check endpoint."""

from fastapi import APIRouter

from app.core.firebase import is_firebase_admin_ready

router = APIRouter(tags=["Health"])


@router.get("/health")
def health_check() -> dict[str, object]:
    return {
        "success": True,
        "data": {
            "status": "ok",
            "firebaseAdminReady": is_firebase_admin_ready(),
        },
    }
