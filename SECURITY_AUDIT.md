# FindBack AI — Security & Privacy Audit

**Audit Date:** 2026-12-10
**Scope:** Authentication, Authorization, Firestore/Storage Rules, Upload Security, Secret Hygiene, Verification Crypto, and API Controls

---

## 1. Authentication & Authorization Audit

| Control | Implementation | Status |
|---------|----------------|--------|
| **Firebase ID Token Verification** | `backend/app/core/security.py` verifies Bearer JWTs via `firebase_admin.auth.verify_id_token(token, check_revoked=True)`, distinguishing `ExpiredIdTokenError` (`401 SESSION_EXPIRED`) and `RevokedIdTokenError` (`401 SESSION_REVOKED`). | Verified |
| **Server-Side RBAC** | `role` is resolved strictly from Firebase custom claims or server-side Firestore `users/{uid}` reads via Admin SDK. Client payloads containing `role` are rejected with `422` (`ConfigDict(extra="forbid")`). | Verified |
| **No Passwords in Firestore** | `UserDocument` and `firestore.rules` (`hasNoPasswordField()`) explicitly forbid storing `password` or `password_hash` fields in `users`. | Verified |
| **IDOR Protection** | `GET /api/matches/{id}`, `GET/POST /api/verifications/{id}`, `GET/POST /api/recoveries/{id}`, `PATCH/DELETE /api/reports/{id}`, and `PATCH /api/notifications/{id}/read` verify ownership or participant UID (`403 FORBIDDEN` otherwise). | Verified |
| **No Self-Approval / LLM Decision** | `VerificationService.review_verification` and `WorkflowService.approve_workflow` block claimants (`403`) and require finder or admin human approval. | Verified |

---

## 2. Database & Storage Rules Audit

### 2.1 `firestore.rules`
- `users/{uid}`: Owner/admin read; create restricted to `role == 'user'`; update enforces `request.resource.data.role == resource.data.role` and `uid` immutability.
- `lost_reports` & `found_reports`: Public read; create requires `reporter_id == request.auth.uid`; update/delete restricted to owner or admin; `private_clues/{docId}` subcollection restricted strictly to report owner or admin.
- `matches`, `verification_requests`, `recovery_cases`, `workflows`, `disputes`: Participant/admin read only; **all direct client writes denied (`allow write: if false;`)**.
- `audit_logs`: Admin read only; `allow write: if false;`.
- `ai_embeddings`: Client `allow read, write: if false;` (backend-only vector index).

### 2.2 `storage.rules`
- Enforces `request.resource.size <= 10 * 1024 * 1024` (10 MB) and `image/(jpeg|png|webp)` content type.
- `items/{uid}/{reportType}/{fileName}` restricts writes to `request.auth.uid == uid` and `reportType in ['lost', 'found']`.
- `evidence/{caseId}/{uid}/{fileName}` restricts both reads and writes to `uid` or `admin`.

---

## 3. Private Clues, PII & Upload Validation Audit
- **Private Verification Clues:** Stored in `{lost_reports|found_reports}/{id}/private_clues/secret` and hashed with keyed HMAC-SHA256 (`hmac_digest`) inside `verification_requests` (`hashed_clues` and `submitted_answer_hashes`). Expected clues and claimant answers are never stored in plaintext inside `verification_requests` and never returned in public endpoints.
- **Public Coordinate & Address Privacy:** `privacy.py` fuzzes public coordinates deterministically within ~150m (`fuzz_coordinates`) and scrubs street-number home addresses, phone numbers, and emails (`sanitize_public_address_label`, `sanitize_public_text`).
- **Gemini OCR Redaction:** `sanitize_sensitive_ocr` strips card numbers (10–19 digits), SSNs (`XXX-XX-XXXX`), emails, and phone numbers from any OCR text returned by Gemini.
- **Upload Validation:** Frontend `storageService.ts` and backend `ReportCreateRequest.validate_image_urls` validate MIME types (`jpeg`, `png`, `webp`), 10 MB size ceiling, and HTTPS Firebase Storage / `gs://` URLs.

---

## 4. Secrets, CORS & Rate Limiting
- **Secrets Protection:** `.gitignore` excludes `.env`, `.env.local`, `*firebase-adminsdk*.json`, and `service-account*.json`. Frontend `.env.example` contains only public `VITE_FIREBASE_*` keys; `GEMINI_API_KEY`, `VERIFICATION_HMAC_SECRET`, and Firebase Admin credentials exist solely on the backend.
- **CORS Restrictions:** `CORSMiddleware` reads explicit `ALLOWED_ORIGINS` from `Settings` (defaults to `http://localhost:5173,http://127.0.0.1:5173`, never wildcard `*`).
- **Rate Limiting:**
  - Verification guessing limited to `max_attempts = 2` (`429 RATE_LIMITED`).
  - API sliding-window limiter (`backend/app/core/rate_limit.py`) protects `POST /api/matches/run/{report_id}`.

---

## 5. Remaining Production Hardening Recommendations
- Set a strong random `VERIFICATION_HMAC_SECRET` in production secret manager before deployment.
- Deploy `firestore.rules` and `storage.rules` via `firebase deploy --only firestore:rules,storage` and verify against the Firebase Emulator Suite in CI.
- Enable `ENABLE_LOCAL_CLIP=true` with `torch` installed on a GPU/CPU worker (or dedicated CLIP inference microservice) for live visual embedding vectors in production.
