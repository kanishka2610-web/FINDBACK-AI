# FindBack AI — Hackathon Scoring Alignment Matrix

## 1. Code Quality
- **Modular Architecture:** Strict separation between React UI components (`frontend/src/components/`), pages (`frontend/src/pages/`), service adapters (`frontend/src/services/`), domain types (`frontend/src/types/`), FastAPI routers (`backend/app/api/v1/`), services (`backend/app/services/`), and specialized agents (`backend/app/agents/`).
- **Strict Typing & Linting:** Frontend passes `tsc --noEmit` and `tsc -b` with `strict: true` and zero `any` types. Backend passes `pyright` (`0 errors, 0 warnings`) and `ruff check` (`All checks passed!`).

## 2. Security
- Backend-only Firebase Admin SDK verifying Bearer ID tokens with `check_revoked=True`.
- Server-enforced RBAC (`user` / `admin`) rejecting client-supplied `role` updates (`422` / `403`).
- Keyed HMAC-SHA256 verification clues & responses (no plaintext secret answers in `verification_requests`), 2-attempt rate limiting (`429`), API sliding-window rate limiter, coordinate fuzzing (~150m), PII/OCR redaction, and explicit Firestore/Storage security rules.

## 3. Efficiency
- **Pre-filtering Before AI:** `MatchingService` filters by active status, opposite report type, category compatibility, and 50 km Haversine radius before computing comparisons.
- **Cached Embeddings:** `ImageEmbeddingService` and `TextSimilarityService` check `VectorIndexStore` before re-invoking CLIP or Gemini embedding APIs.
- **Pagination & Async Processing:** `GET /api/reports` and `GET /api/matches` implement server-side pagination; AI enrichment and initial matching run asynchronously via FastAPI `BackgroundTasks`.
- **Frontend Splitting:** Route-level `React.lazy` code splitting and debounced search/filter queries minimize unnecessary rerenders and initial bundle size.

## 4. Testing
- **Backend Pytest:** **32 / 32** tests passing across authentication/RBAC, reports CRUD & privacy, Gemini/CLIP/text AI intelligence, weighted matching formula & decay, verification/recovery/FCM notifications, and end-to-end 5-journey integration.
- **Frontend Vitest:** **9 / 9** test files (**16 / 16** tests) passing across components, landing page, auth/route guards, 10-category reporting forms, workflow progress UI, verification, and notifications.

## 5. Accessibility & UX
- Built on the persisted **UI UX Pro Max** design system ([MASTER.md](file:///c:/Users/kanis/OneDrive/Desktop/findback/design-system/findback-ai/MASTER.md)).
- Light theme primary + dark mode toggle, semantic HTML (`<header>`, `<nav>`, `<main>`, `<footer>`), skip-to-content link, `focus-visible` rings, `aria-live="polite"` toast feedback, icon + text `StatusBadge` pills, `prefers-reduced-motion` support, and responsive layouts (`375px` to `1440px`).

## 6. Problem Statement Alignment
| Requirement | Implementation |
|-------------|----------------|
| Image-based matching | CLIP embeddings + cosine similarity (40% weight) + Gemini visual extraction |
| Description-based matching | Gemini attribute normalization + semantic text embeddings (25% weight) |
| Location-based matching | Haversine distance + configurable decay (20% weight) + Leaflet/OpenStreetMap + Nominatim geocoding |
| Timestamp-based matching | Configurable time decay with day-level approximate/unknown time tolerance (15% weight) |
| Potential match discovery | Automated background matching + `POST /api/matches/run/{id}` + human-readable `match_reasons[]` |
| Ownership verification | Blind Q&A with finder clues, HMAC comparison, rate limiting, and mandatory human approval |
| Notifications | FCM push + Firestore in-app Notification Center across all 8 lifecycle events |
| Agentic recovery workflow | 6-stage state machine, 5 specialized least-privilege agents, `WorkflowService` orchestrator, and live `WorkflowProgressPanel` UI |

## 7. Google Services Integration
- **Firebase Authentication:** Email/password, Google OAuth, password reset, persistent local sessions, backend JWT verification.
- **Cloud Firestore:** 11 secured collections (`users`, `lost_reports`, `found_reports`, `matches`, `verification_requests`, `notifications`, `recovery_cases`, `audit_logs`, `workflows`, `disputes`, `ai_embeddings`).
- **Firebase Storage:** Validated image uploads (`items/{uid}/{lost|found}/...`) with `storage.rules`.
- **Firebase Cloud Messaging:** Device registration (`POST /api/notifications/register-device`), service worker (`firebase-messaging-sw.js`), preference checks, and stale token pruning.
- **Google Gemini API:** Backend-only structured JSON image understanding (`gemini-2.5-flash`), description normalization, and semantic text embeddings (`text-embedding-004`) with retries, timeouts, and graceful fallbacks.
