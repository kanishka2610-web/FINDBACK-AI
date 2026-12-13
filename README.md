# FindBack AI

> **Lost something? Let's bring it back.**  
> AI-powered Lost & Found platform that matches lost and found reports using image analysis, normalized descriptions, geospatial proximity, and timestamp compatibility—backed by zero-leakage ownership verification and a staged human-in-the-loop recovery workflow.

---

## 1. Project Overview

FindBack AI helps communities, campuses, and transit hubs reunite lost belongings with their rightful owners without exposing sensitive personal data or letting bad actors falsely claim found items. Public visitors can freely search and browse lost/found reports, while reporting, camera/photo upload, matching, verification, and recovery coordination are protected by Firebase Authentication and FastAPI server-side authorization.

## 2. Problem Statement

Conventional lost-and-found boards fail for three reasons:
1. Unstructured text posts make it hard to connect visually similar items across different descriptions.
2. Publicly listing distinctive item traits enables fraudulent claims.
3. Coordinating handovers between strangers without consent controls creates privacy and safety risks.

FindBack AI solves all three with multimodal candidate matching, HMAC-hashed private verification clues with human-in-the-loop approval, and a tracked recovery workflow.

## 3. Features

- **Guest Public Browsing (`/`, `/browse`):** Open browsing without sign-in across Lost/Found tabs, search, category/location/date/status filters, responsive mobile slide-up filter drawer, OpenStreetMap approximate public location view, and Item Detail Modal.
- **Auth-Gated Reporting & Management:** Guest attempts to report or modify items trigger an in-app authentication dialog (Login, Register, Continue with Google) and redirect seamlessly back to the requested reporting route.
- **Device Camera Capture & Blaze-Free Image Uploads:** `CameraCaptureModal` (`getUserMedia`, rear camera default, front/rear switch, canvas compression up to `1600px` at JPEG `0.82`) + gallery picker uploading via `POST /api/v1/uploads/images` (5 MB limit, Pillow + MIME validation, local `uploads/items/` storage + Firestore metadata, zero Blaze Storage plan required).
- **AI Enrichment Pipeline:** Background Google Gemini vision + text normalization (`gemini-2.5-flash`) with retry/timeout/fallback handling and optional local CLIP image embeddings (`ENABLE_LOCAL_CLIP`).
- **4-Signal Scoring & Match Explanations:** Combines image, description, Haversine distance, and timestamp proximity with human-readable rationales.
- **Zero-Leakage Ownership Verification:** Finder private clues are isolated in `private_clues/secret` subcollections and HMAC-SHA256 digests (`MAX_VERIFICATION_ATTEMPTS = 2`), requiring human approval (`finder` or `admin`)—never automated LLM auto-approval.
- **6-Stage Agentic Recovery Workflow:** Orchestrates Analysis -> Match Discovery -> Notification -> Verification -> Recovery Coordination (contact consent, public safe handover zone, dual confirmation, disputes) -> Case Closure + immutable `audit_logs`.
- **Notifications (In-App + FCM):** Firestore-backed notification center, unread tracking, deduplication keys, and FCM device token registration.
- **Mobile-First & PWA Support:** Responsive from `320px` up to desktop, fixed mobile bottom navigation bar, safe-area support, `manifest.webmanifest`, and static-only service worker (`public/sw.js`).

## 4. Architecture

```mermaid
flowchart LR
    User["Mobile / Desktop Browser (React + Vite + PWA)"]
    FBAuth["Firebase Authentication & Google OAuth"]
    API["FastAPI Backend (Python 3.10)"]
    Firestore["Cloud Firestore (default db)"]
    LocalUploads["Local Backend Image Storage (uploads/items)"]
    Gemini["Google Gemini API (gemini-2.5-flash / text-embedding-004)"]
    FCM["Firebase Cloud Messaging"]

    User -->|"Sign in / ID Token"| FBAuth
    User -->|"Public GET / Authenticated REST + Multipart"| API
    API -->|"Verify JWT + Check Revoked"| FBAuth
    API -->|"CRUD, Matches, Workflows, Audit Logs"| Firestore
    API -->|"Validate + Store JPEG/PNG/WebP"| LocalUploads
    API -->|"Vision Extraction & Text Normalization"| Gemini
    API -->|"Push Alerts (when device tokens exist)"| FCM
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for module-level structure.

## 5. Technology Stack

- **Frontend:** React 19, TypeScript 5.8 (strict), Vite 6, Tailwind CSS v4, React Router 7, Leaflet + OpenStreetMap, Lucide Icons, Vitest + React Testing Library.
- **Backend:** Python 3.10+, FastAPI, Pydantic v2, Uvicorn, Pillow, NumPy, `httpx`, Pytest.
- **Google & Firebase Services:** Firebase Authentication (Email/Password + Google OAuth), Firebase Admin SDK, Cloud Firestore (`(default)` Native database), Firebase Cloud Messaging, Google Gemini API (`google-genai`).

## 6. Application Workflow

1. **Browse (`/` & `/browse`):** Guests explore lost/found reports and public approximate locations (`150m` fuzzy radius).
2. **Authenticate (`/auth` or `AuthPromptModal`):** Sign up, log in, or continue with Google. Backend syncs `users/{uid}` cleanly at `POST /api/v1/auth/session`.
3. **Report (`/report/lost`, `/report/found`):** Capture photo or pick from gallery -> pin location on OpenStreetMap -> enter public description + isolated private clues.
4. **Enrich & Match (`ai_pipeline.py`, `matching_service.py`):** Background Gemini normalization + matching engine evaluates opposite-type reports filtered by active status, category, and 50 km radius.
5. **Verify (`verification_service.py`):** Finder sets challenge clues -> claimant submits answers -> HMAC + token overlap creates an **advisory score** -> finder/admin explicitly approves or rejects.
6. **Recover (`recovery_service.py`, `workflow_service.py`):** Dual contact consent, public handover scheduling, dual recovery confirmation, or dispute escalation logged to `audit_logs`.

## 7. AI Matching Methodology

Candidate scoring combines four normalized signals (`0`–`100` each):

$$\text{Final Match Score} = (0.40 \times \text{Image}) + (0.25 \times \text{Description}) + (0.20 \times \text{Location}) + (0.15 \times \text{Timestamp})$$

- **Image Similarity (40%):** Cosine similarity on normalized CLIP image embeddings (`ai_embeddings`), defaulting to `0.0` if `ENABLE_LOCAL_CLIP=false` or no image vectors are indexed.
- **Description Similarity (25%):** Cosine similarity on Gemini `text-embedding-004` vectors when available, falling back to token Jaccard overlap.
- **Location Proximity (20%):** Haversine distance with exponential decay (`distance_decay_km=8.0`, gated at `max_candidate_radius_km=50.0`).
- **Timestamp Proximity (15%):** Asymmetric exponential time decay penalizing "found before lost" impossibilities and widening tolerance when `time_unknown=true`.

## 8. Matching Score Explanation

Scores classify candidate similarity only—**not ownership probability**:
- **85–100:** `strong_potential_match`
- **70–84:** `good_potential_match`
- **50–69:** `possible_match`
- **< 50:** `below_threshold` (excluded by default)

Human-readable reasons (`build_match_reasons`) summarize matched visual/text traits, color overlap, distance in km, and time compatibility.

## 9. Database Structure

Cloud Firestore collections enforced via Admin SDK & [firestore.rules](firestore.rules):
- `users/{uid}` (+ `fcm_tokens/{tokenId}`)
- `lost_reports/{reportId}` (+ isolated subcollection `private_clues/secret`)
- `found_reports/{reportId}` (+ isolated subcollection `private_clues/secret`)
- `uploaded_images/{imageId}`
- `matches/{matchId}`
- `verification_requests/{requestId}` (stores HMAC digests—no plaintext clues returned to claimants)
- `recovery_cases/{caseId}`
- `workflows/{workflowId}`
- `notifications/{notificationId}`
- `disputes/{disputeId}`
- `ai_embeddings/{modality:reportId}`
- `audit_logs/{logId}`

## 10. Google Services Integration

Detailed integration inventory is documented in [docs/GOOGLE_SERVICES.md](docs/GOOGLE_SERVICES.md):
- **Firebase Auth & Google OAuth:** Live client sign-in + backend `verify_id_token(check_revoked=True)`.
- **Cloud Firestore:** Live `(default)` database read/write verified on project `findbackai-248b0`.
- **Google Gemini API (`gemini-2.5-flash`):** Live description normalization verified (`is_fallback: False`).
- **Firebase Storage:** Optional via `ENABLE_FIREBASE_STORAGE=true` (disabled by default to avoid Blaze upgrade; local backend storage handles item photos).
- **Firebase Cloud Messaging:** Device token storage + `messaging.send()` implemented (`VITE_FIREBASE_VAPID_KEY` needed for live web push browser tokens).

## 11. Authentication Workflow

1. Frontend signs in via Firebase Web SDK (`signInWithEmailAndPassword`, `createUserWithEmailAndPassword`, or `signInWithPopup`).
2. `apiClient.ts` attaches `Authorization: Bearer <Firebase ID Token>` on every protected call and refreshes once on `401`.
3. FastAPI `get_current_user` verifies the JWT signature, expiry, and revocation status, resolves role strictly from Firebase custom claims or server `users/{uid}` (never trusting client role payloads), and syncs `POST /api/v1/auth/session`.

## 12. Security Measures

See [docs/SECURITY.md](docs/SECURITY.md). Highlights: `extra="forbid"` Pydantic schemas, sliding-window IP rate limiting across auth/upload/report/AI/match/verification endpoints, 5 MB + Pillow magic-byte image validation, path-traversal prevention + `X-Content-Type-Options: nosniff`, upload ownership verification, fuzzed public coordinates (`150m`), PII scrubbing, and HMAC verification digests.

## 13. Installation Instructions

### Prerequisites
- Python 3.10+ (`python --version`)
- Node.js 20+ and npm

### Backend Setup
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
```

### Frontend Setup
```powershell
cd frontend
npm install
```

## 14. Environment Variable Setup

Copy the example templates and populate your own credentials (never commit `.env` or service account files):

- **Backend:** copy `backend/.env.example` to `backend/.env`
  - `ALLOWED_ORIGINS` (e.g., `http://localhost:5173,http://127.0.0.1:5173`)
  - `FIREBASE_SERVICE_ACCOUNT_PATH` (or `FIREBASE_SERVICE_ACCOUNT_JSON`), `FIREBASE_PROJECT_ID`
  - `GEMINI_API_KEY`, `VERIFICATION_HMAC_SECRET`
  - `ENABLE_FIREBASE_STORAGE=false`, `LOCAL_UPLOAD_DIR=uploads`, `MAX_UPLOAD_IMAGE_MB=5`
- **Frontend:** copy `frontend/.env.example` to `frontend/.env`
  - `VITE_API_BASE_URL=http://localhost:8000/api/v1`, `VITE_API_ORIGIN=http://localhost:8000`, `VITE_USE_LIVE_BACKEND=true`
  - Public `VITE_FIREBASE_*` Web App config keys
  - `VITE_ENABLE_FIREBASE_STORAGE=false`

## 15. Local Development Commands

Start the FastAPI backend:
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Start the React + Vite frontend:
```powershell
cd frontend
npm run dev
```

Access locally:
- Frontend: `http://localhost:5173`
- Backend Swagger Docs: `http://127.0.0.1:8000/docs`

## 16. Testing Instructions

See [docs/TESTING.md](docs/TESTING.md).

```powershell
# Backend tests (offline unit/integration suite with isolated FakeFirestore/mocks)
cd backend
.\.venv\Scripts\python.exe -m pytest -v

# Frontend TypeScript check, Vitest suite, and production build
cd frontend
npm run typecheck
npm test
npm run build
```

## 17. Deployment Instructions

1. Deploy Firestore & optional Storage rules: `firebase deploy --only firestore:rules` (and `storage` if Blaze is enabled).
2. Build frontend static bundle (`cd frontend && npm run build`) and deploy `frontend/dist` to Firebase Hosting (`firebase deploy --only hosting`).
3. Host the FastAPI backend on Cloud Run or a Python ASGI container with persistent/cloud object storage if scaling beyond single-instance `uploads/`.
4. Set production `ALLOWED_ORIGINS`, `VERIFICATION_HMAC_SECRET`, `GEMINI_API_KEY`, and Firebase Admin credentials via secret manager env vars, and add your production HTTPS domain under Firebase Console -> Authentication -> Authorized domains.

## 18. Known Limitations

- `ENABLE_LOCAL_CLIP` defaults to `false` to keep local dev memory light; without CLIP or image vectors, `image_similarity` defaults to `0.0` while text/location/time signals carry the match score.
- Local image uploads under `backend/uploads/items/` require shared/persistent storage in multi-instance cloud deployments unless `ENABLE_FIREBASE_STORAGE=true` is enabled.
- `SlidingWindowRateLimiter` uses per-process in-memory deques (sufficient for single-node/hackathon scale, not distributed across multiple workers).
- Browser FCM push notifications require a configured `VITE_FIREBASE_VAPID_KEY` and HTTPS.
- Automated `chrome_devtools` viewport testing requires enabling Chrome remote debugging; responsive widths were verified via unit tests and build/layout inspection.


PROJECT LINK :https://findback-ai-xi.vercel.app/


## 19. Future Improvements

- Deploy distributed Redis-backed rate limiting and cloud object storage when scaling beyond single-node hosting.
- Add indexed Firestore composite queries + pagination cursors for large report volumes (`>10,000` reports).
- Add Playwright E2E mobile viewport CI checks and real-device iOS/Android camera test harness.
