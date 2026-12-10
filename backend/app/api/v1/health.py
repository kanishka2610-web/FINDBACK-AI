"""Health check endpoint."""

from fastapi import APIRouter, Request

from app.core.firebase import is_firebase_admin_ready

router = APIRouter(tags=["Health"])


@router.get("/health")
def health_check(request: Request) -> dict[str, object]:
    init_err = getattr(request.app.state, "firebase_init_error", None)
    return {
        "success": True,
        "data": {
            "status": "ok",
            "firebaseAdminReady": is_firebase_admin_ready(),
            **({"firebaseInitError": init_err} if init_err else {}),
        },
    }
