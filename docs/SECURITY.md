# FindBack AI — Security Architecture & Audit

## Authentication & Authorization
1. **Firebase ID Token Verification:** Protected endpoints depend on `get_current_user` ([backend/app/core/security.py](../backend/app/core/security.py)), which invokes `fb_auth.verify_id_token(id_token, check_revoked=True)` via Firebase Admin SDK. Missing, invalid, expired, or revoked tokens return HTTP `401`.
2. **Server-Derived Identity & RBAC:** `uid`, `email`, and `role` are always derived from verified JWT claims and Firestore `users/{uid}` (`_resolve_server_role`), never trusted from client request bodies. Admin endpoints enforce `require_admin` (`403` otherwise).
3. **Strict Input Schemas:** Pydantic request models specify `ConfigDict(extra="forbid")`, rejecting client-supplied `uid`, `role`, `reporter_id`, or `password` fields with HTTP `422`.
4. **Object-Level Ownership Checks:**
   - `PATCH`/`DELETE /api/reports/{id}` allow only the original `reporter_id` or `admin`.
   - Local uploaded image URLs attached to reports are verified against `uploaded_images/{image_id}.uploader_uid` (`verify_image_ownership`).
   - Matches, verification requests, recovery cases, and workflows authorize only participating `claimant_uid`, `finder_uid`, or `admin`.

## Data & Privacy Protection
- **Secret Clue Isolation:** `private_clues` and exact coordinates are stored in `lost_reports/{id}/private_clues/secret` and `found_reports/{id}/private_clues/secret` and excluded from public browse/list responses.
- **No Plaintext Verification Answers Exposed:** [verification_service.py](../backend/app/services/verification_service.py) converts secrets into keyed HMAC-SHA256 digests (`hmac_digest`) and redacted token sets, caps verification tries at `MAX_VERIFICATION_ATTEMPTS = 2`, and prohibits automated LLM final approval (`human_decision_required = True`).
- **No Base64 Images in Firestore:** `ReportCreateRequest.validate_image_urls` rejects `data:image/` strings; all live report photos must be uploaded via `POST /api/v1/uploads/images` (or HTTPS Firebase Storage when enabled).
- **Safe Image Upload & Serving:** [upload_service.py](../backend/app/services/upload_service.py) validates MIME types (`image/jpeg`, `image/png`, `image/webp`), enforces the 5 MB limit, verifies actual image headers/structure via Pillow, stores using UUID hex filenames, validates `GET /api/v1/uploads/items/{filename}` against `^[a-f0-9]{32}\.(jpg|png|webp)$`, and serves images with `X-Content-Type-Options: nosniff`.
- **Rate Limiting:** [rate_limit.py](../backend/app/core/rate_limit.py) enforces sliding-window IP limits on `/api/v1/auth/session` (30/60s), `/api/v1/uploads/images` (20/60s), `/api/reports/lost|found` (20/60s), `/api/ai/*` (15/60s), `/api/matches/run/*` (30/60s), and `/api/verifications/*/submit` (10/60s).
- **CORS & Structured Error Responses:** [main.py](../backend/app/main.py) handles `GoogleAPICallError` and unhandled exceptions with CORS headers on allowed origins so browser clients receive structured JSON instead of opaque CORS failures.
- **Service Worker Cache Isolation:** [sw.js](../frontend/public/sw.js) strictly caches static assets and never caches non-GET requests, `/api/*`, `Authorization`-bearing requests, or Firebase/Google API origins.

## Secret Hygiene & Rules
- `.gitignore` excludes `.env`, `*firebase-adminsdk*.json`, `service-account*.json`, and `uploads/`.
- [firestore.rules](../firestore.rules) locks down `matches`, `verification_requests`, `recovery_cases`, `workflows`, `disputes`, `ai_embeddings`, `uploaded_images`, and `audit_logs` to backend writes only (`allow write: if false`).
- [storage.rules](../storage.rules) enforces authenticated owner paths and 5 MB JPEG/PNG/WebP limits if Firebase Storage is enabled later.
