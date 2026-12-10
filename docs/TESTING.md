# FindBack AI — Testing & Verification Report

## 1. Automated Backend Suite (`pytest`)
- **Command:** `cd backend && .\.venv\Scripts\python.exe -m pytest -v`
- **Isolation:** [backend/tests/conftest.py](../backend/tests/conftest.py) clears Firebase/Gemini `.env` credentials and resets rate limiters per test so unit/integration tests remain fast, offline, and deterministic with `FakeFirestore` + mocked `verify_firebase_id_token`.
- **Latest Observed Result:** **41 passed, 0 failed** in `3.72s`.
  - `test_agentic_workflow.py` (4 tests): state machine invalid-transition rejection, notification deduplication, full 6-stage approval/recovery flow, workflow rejection.
  - `test_ai_intelligence_layer.py` (7 tests): OCR PII scrubbing, Gemini schema + redaction (mocked), retry/fallback behavior, invalid MIME rejection, CLIP L2 norm + vector store, 8-signal breakdown, async enrichment failure tolerance.
  - `test_e2e_user_journeys.py` (1 test): end-to-end 5-journey API lifecycle.
  - `test_firebase_auth_and_rbac.py` (10 tests): health + security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), missing/expired/revoked JWT `401`, session sync new & existing users, role tampering rejection (`422`), admin RBAC enforcement, FCM token registration, `503` + CORS handling when Firestore API disabled.
  - `test_local_uploads_and_firestore.py` (6 tests): upload `401` enforcement, local image storage + Firestore metadata + retrieval, MIME/Pillow spoof/size rejection, path-traversal filename validation, image ownership (`403`) + base64 rejection (`422`) + guest read + AI local file fetch, `429` upload rate limiting.
  - `test_matching_engine.py` (5 tests): weighted formula, Haversine decay, timestamp handling (exact & unknown times), matching prefiltering & dedup, Gemini Vision visual similarity & batch-hydrated `/api/matches?include_reports=true`.
  - `test_reports_api.py` (4 tests): Lost/Found creation + secret isolation, pagination/filtering, owner/admin patch/delete RBAC, bad input validation.
  - `test_verification_recovery_and_notifications.py` (4 tests): unauthorized claim/access rejection, HMAC clue checks + rate limiting, recovery state machine + dual confirmation, disputes + FCM lifecycle.

## 2. Backend Bytecode Compile & Static Checks
- `.\.venv\Scripts\python.exe -m compileall app tests`: **passed** (exit code `0`).
- **Limitation:** `ruff` and `pyright` are not installed inside `backend\.venv`.

## 3. Frontend TypeScript, Vitest & Build
- `tsc -b` (`npm run typecheck`): **passed** (`0` errors).
- `vitest run` (`npm test`): **11/11 test files passed, 28/28 tests passed**:
  - `AuthAndRoutes.test.tsx` (5 tests)
  - `CameraCapture.test.tsx` (3 tests — delayed permission request, rear camera preference, canvas capture + Retake + Use Photo, track cleanup on close, denial fallback + independent gallery picker)
  - `MobileAndPwa.test.tsx` (6 tests — bottom nav + guest auth gate, mobile filter drawer toggle, `<=1600px` JPEG `0.82` capture compression, manifest & static-only `sw.js` API exclusion, live error state on `NotificationsPage`, secondary page A11y headings/controls)
  - `ReportsFlow.test.tsx` (6 tests — guest blocked from submitting, Landing -> Auth Modal -> Lost redirect, authenticated Lost/Found submission, guest browse & ItemDetailModal, 5 MB + MIME validation)
  - `NotificationsAndVerification.test.tsx` (2 tests), `LandingPage.test.tsx`, `ItemCard.test.tsx`, `FilterPanel.test.tsx`, `MatchScoreCard.test.tsx`, `StatusBadge.test.tsx`, `WorkflowProgressPanel.test.tsx` (1 test each).
- `vite build`: **passed** (`0` errors; code-split into `firebase` 341.45 kB, `index` 285.60 kB, `leaflet` 149.58 kB, `react-vendor` 52.47 kB — zero chunks >= 500 kB).

## 4. Live Cloud Integrations Verified (Outside Sandbox)
- **Live Cloud Firestore (`findbackai-248b0`, `(default)` in `asia-south1`):** Verified live Admin SDK init, user session write/read, Lost/Found report CRUD, secret clue isolation, candidate match creation, and synthetic cleanup (`exit code 0`).
- **Live Gemini API (`gemini-2.5-flash`):** Verified BOTH live `GeminiService().normalize_description(...)` AND live `GeminiService().analyze_item_image(...)` on a real PNG image, returning structured attributes with `is_fallback: False` (`exit code 0`).
- **Live HTTP Servers:** Verified `http://127.0.0.1:8000/api/v1/health` (`200`), `http://127.0.0.1:8000/api/reports` (`200`), `http://127.0.0.1:8000/api/v1/uploads/images` unauthenticated (`401`), `http://localhost:5173/` (`200`), `/manifest.webmanifest` (`200`), `/sw.js` (`200`).
- **Unverified Live Flows:** Automated `chrome_devtools` responsive viewport audit could not run because local Chrome remote debugging (`DevToolsActivePort`) was not active; live FCM browser push receipt requires `VITE_FIREBASE_VAPID_KEY` and an active browser notification grant.
