"""FastAPI application factory for FindBack AI."""

import logging
from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from google.api_core.exceptions import GoogleAPICallError
from starlette.middleware.base import RequestResponseEndpoint
from starlette.responses import Response

from app.api.v1 import (
    admin,
    ai,
    auth,
    health,
    matches,
    notifications,
    recoveries,
    reports,
    uploads,
    verifications,
    workflows,
)
from app.core.config import get_settings
from app.core.firebase import init_firebase_admin

logger = logging.getLogger(__name__)


def _cors_headers_for_request(request: Request, allowed_origins: list[str]) -> dict[str, str]:
    origin = request.headers.get("origin")
    if not origin:
        return {}
    if "*" in allowed_origins or origin in allowed_origins:
        return {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
            "Vary": "Origin",
        }
    return {}


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    try:
        init_firebase_admin()
        app.state.firebase_init_error = None
    except Exception as exc:  # noqa: BLE001
        logger.exception("Firebase Admin startup initialization failed: %s", exc)
        app.state.firebase_init_error = type(exc).__name__
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def security_headers_middleware(
        request: Request, call_next: RequestResponseEndpoint
    ) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy", "camera=(self), geolocation=(self), microphone=()"
        )
        return response

    @app.exception_handler(GoogleAPICallError)
    async def google_api_exception_handler(
        request: Request, exc: GoogleAPICallError
    ) -> JSONResponse:
        logger.exception("Google/Firebase backend service error: %s", exc)
        raw_message = str(exc)
        if (
            "firestore.googleapis.com" in raw_message
            or "Cloud Firestore API" in raw_message
            or "does not exist for project" in raw_message
        ):
            message = (
                "Cloud Firestore API is disabled or the Firestore database has not been "
                "created yet for this Firebase project. Enable Cloud Firestore API and "
                "create the Firestore database in Firebase Console, then retry."
            )
            code = "FIRESTORE_UNAVAILABLE"
        else:
            message = "A Firebase or Google Cloud backend service error occurred."
            code = "FIREBASE_SERVICE_UNAVAILABLE"

        return JSONResponse(
            status_code=503,
            content={
                "success": False,
                "error": {
                    "code": code,
                    "message": message,
                },
            },
            headers=_cors_headers_for_request(request, settings.cors_origins),
        )

    @app.exception_handler(RuntimeError)
    async def runtime_error_handler(
        request: Request, exc: RuntimeError
    ) -> JSONResponse:
        msg = str(exc)
        if "Firebase Admin SDK is not initialized" in msg:
            return JSONResponse(
                status_code=503,
                content={
                    "success": False,
                    "error": {
                        "code": "FIREBASE_NOT_INITIALIZED",
                        "message": "Backend Firebase Admin SDK credentials are missing or invalid in server environment variables.",
                    },
                },
                headers=_cors_headers_for_request(request, settings.cors_origins),
            )
        logger.exception("Unhandled runtime error: %s", exc)
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "error": {
                    "code": "INTERNAL_SERVER_ERROR",
                    "message": "An unexpected runtime error occurred. Please try again.",
                },
            },
            headers=_cors_headers_for_request(request, settings.cors_origins),
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(
        request: Request, exc: Exception
    ) -> JSONResponse:
        logger.exception("Unhandled server exception: %s", exc)
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "error": {
                    "code": "INTERNAL_SERVER_ERROR",
                    "message": "An unexpected server error occurred. Please try again.",
                },
            },
            headers=_cors_headers_for_request(request, settings.cors_origins),
        )

    prefix = settings.api_v1_prefix
    app.include_router(health.router, prefix=prefix)
    app.include_router(auth.router, prefix=prefix)
    app.include_router(admin.router, prefix=prefix)
    app.include_router(uploads.router, prefix=prefix)
    app.include_router(reports.router)
    app.include_router(ai.router)
    app.include_router(matches.router)
    app.include_router(workflows.router)
    app.include_router(verifications.router)
    app.include_router(recoveries.router)
    app.include_router(notifications.router)
    return app


app = create_app()
