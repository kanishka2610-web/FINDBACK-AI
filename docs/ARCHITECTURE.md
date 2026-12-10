# FindBack AI — Architecture

## System Overview

FindBack AI separates a strict TypeScript React PWA client (`frontend/`) from an authenticated Python/FastAPI backend (`backend/`) backed by Cloud Firestore, Google Gemini (`google-genai`), and local image storage.

```mermaid
flowchart TB
    subgraph Client["Frontend (React 19 + Vite + Tailwind v4)"]
        Router["AppRouter + ProtectedRoute + AuthPromptProvider"]
        Pages["Landing, Browse, ReportLost/Found, Dashboard, Verification, Admin"]
        Media["CameraCaptureModal + ImageUploader + LocationPicker (Leaflet)"]
        Services["apiClient (Bearer JWT), authService, itemsService, storageService"]
        PWA["manifest.webmanifest + sw.js (static shell only)"]
    end

    subgraph Backend["Backend (FastAPI + Pydantic v2)"]
        MW["CORS + Structured Exception Handlers"]
        Routers["auth, reports, uploads, ai, matches, workflows, verifications, recoveries, notifications, admin"]
        Security["Firebase ID Token Verification + Server RBAC + SlidingWindowRateLimiter"]
        Agents["WorkflowStateMachine + Analysis / Match / Verification / Notification / Recovery Agents"]
        Storage["upload_service.py (Pillow validation + uploads/items/)"]
    end

    subgraph Cloud["External Google Services"]
        FBAuth["Firebase Authentication"]
        Firestore["Cloud Firestore ((default) asia-south1)"]
        Gemini["Google Gemini API"]
        FCM["Firebase Cloud Messaging"]
    end

    Router --> Pages --> Media
    Pages --> Services
    Services -->|"HTTPS/REST + Bearer JWT"| MW --> Routers
    Routers --> Security --> FBAuth
    Routers --> Agents --> Firestore
    Agents --> Gemini
    Agents --> FCM
    Routers --> Storage
```

## Folder Structure

### Backend (`backend/app/`)
- `core/`: `config.py` (Pydantic settings), `firebase.py` (Firebase Admin init, ID token check, Firestore/FCM helpers), `security.py` (`get_current_user`, `require_admin`), `rate_limit.py` (sliding-window limiter).
- `schemas/`: `user.py`, `report.py`, `ai_schemas.py` (`extra="forbid"` strict schemas).
- `api/v1/`: `health.py`, `auth.py`, `reports.py`, `uploads.py`, `ai.py`, `matches.py`, `workflows.py`, `verifications.py`, `recoveries.py`, `notifications.py`, `admin.py`.
- `services/`: `user_service.py`, `report_service.py`, `upload_service.py`, `gemini_service.py`, `image_embedding_service.py`, `text_similarity_service.py`, `ai_pipeline.py`, `location_service.py`, `timestamp_service.py`, `matching_service.py`, `verification_service.py`, `recovery_service.py`, `notification_service.py`, `workflow_service.py`.
- `agents/`: `state_machine.py`, `tools.py`, `report_analysis_agent.py`, `match_discovery_agent.py`, `verification_assistant.py`, `notification_agent.py`, `recovery_coordination_agent.py`.
- `utils/`: `geo.py` (Haversine distance & time-decay helpers), `privacy.py` (coordinate fuzzing & PII scrubbing).

### Frontend (`frontend/src/`)
- `config/`: `constants.ts`, `env.ts`, `firebase.ts`.
- `lib/`: `firebase.ts`, `pwa.ts`.
- `contexts/` & `context/`: `AuthContext.tsx`, `AuthPromptContext.tsx`, `ThemeContext.tsx`, `ToastContext.tsx`.
- `routes/`: `AppRouter.tsx`, `ProtectedRoute.tsx`.
- `components/`: `auth/` (`AuthPromptModal`, `ReportAuthGate`), `common/` (`SearchBar`, `FilterPanel`, `StatusBadge`, `ConfirmationModal`, `EmptyState`, `LoadingSkeleton`), `items/` (`ItemCard`, `ItemDetailModal`, `ImageUploader`, `CameraCaptureModal`, `LocationPicker`), `layout/` (`AppShell`, `Navbar`, `Sidebar`, `Footer`, `MobileBottomNav`), `matches/`, `notifications/`, `workflows/`.
- `pages/`: `LandingPage`, `BrowseItemsPage`, `AuthPage`, `ReportLostPage`, `ReportFoundPage`, `DashboardPage`, `MatchDetailsPage`, `VerificationCenterPage`, `NotificationsPage`, `ProfileSettingsPage`, `AdminDashboardPage`.
- `services/`: `apiClient.ts`, `authService.ts`, `itemsService.ts`, `storageService.ts`, `matchesService.ts`, `verificationService.ts`, `notificationsService.ts`, `workflowsService.ts`, `adminService.ts`.

## Design Constraints Preserved
- Public read-only access for `GET /api/reports` and `GET /api/reports/{id}` never exposes `private_clues` or exact home coordinates (`fuzz_coordinates` applies deterministic ~150m offset).
- Demo mode (`DEMO_*` fixtures) activates strictly when Firebase/live backend flags are disabled; live backend mode propagates real API errors rather than substituting mock data.
