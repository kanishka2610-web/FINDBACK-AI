# FindBack AI — Implementation Plan

This plan sequences delivery from architectural specification to frontend foundation, backend services, AI matching, agentic verification, and end-to-end verification.

---

## Phase 0: Architecture & Design System (Complete Before Coding)
- [x] Inspect workspace and toolchain (`Node v24`, `npm 11`, `Python 3.10`).
- [x] Generate and persist UI UX Pro Max design system (`design-system/findback-ai/MASTER.md`).
- [x] Author `ARCHITECTURE.md`, `IMPLEMENTATION_PLAN.md`, `API_SPECIFICATION.md`, `DATABASE_SCHEMA.md`, and `SECURITY_PLAN.md`.

---

## Phase 1: Frontend Foundation (Current Target)
**Goal:** A modular, accessible, responsive, TypeScript-strict React + Vite + Tailwind CSS frontend covering all 11 pages and 14 reusable components, cleanly separated from services and verified with build + Vitest.

1. **Project Initialization & Tooling**
   - Configure `vite`, `react`, `react-router-dom`, `tailwindcss`, `lucide-react`, `leaflet`, `@types/leaflet`, `firebase` (client SDK), `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`.
   - Set up `tsconfig.json` (`strict: true`, no implicit `any`), Tailwind CSS design tokens, light/dark CSS variables, and Google Fonts (`Space Grotesk`, `DM Sans`, `JetBrains Mono`).
2. **Domain Types & Service Layer**
   - Define strict TypeScript interfaces in `src/types/` for items, matches, verifications, notifications, users, and admin actions.
   - Implement `src/services/` (`apiClient`, `authService`, `itemsService`, `matchesService`, `verificationService`, `notificationsService`, `adminService`) with clean fallback behavior when running in local Demo Preview Mode (clearly labeled as demo data, never fake live platform stats).
3. **Reusable UI Component Library (14 Components)**
   - Layout: `Navbar`, `Sidebar`, `Footer`, `AppShell`.
   - Common: `StatusBadge`, `LoadingSkeleton`, `EmptyState`, `ConfirmationModal`, `SearchBar`, `FilterPanel`.
   - Domain: `ItemCard`, `ImageUploader`, `LocationPicker` (Leaflet + OpenStreetMap), `MatchScoreCard`, `NotificationCard`.
4. **All 11 Application Pages & Routing**
   - `LandingPage`, `AuthPage` (Login, Signup, Google, Forgot Password, Onboarding), `DashboardPage`, `ReportLostPage`, `ReportFoundPage`, `BrowseItemsPage` (List + Map view), `MatchDetailsPage`, `VerificationCenterPage`, `NotificationsPage`, `ProfileSettingsPage`, `AdminDashboardPage`.
5. **Frontend Verification**
   - Run `npx tsc --noEmit`, `npm test` (Vitest), `npm run build`, and verify `vite` dev server starts cleanly.

---

## Phase 2: Backend Core & Firebase Integration (`backend/`)
**Goal:** FastAPI modular server with Firebase Admin SDK verification and Firestore CRUD.
1. Initialize FastAPI app, Pydantic v2 settings, Firebase Admin wrapper, and JWT Auth middleware (`verify_id_token`).
2. Implement `/health`, `/auth/session`, `/items` (with public/private field splitting), and `/notifications` endpoints.
3. Implement Firebase Storage signed upload/validation + EXIF stripping.
4. Add Pytest unit tests for auth guards, schemas, and item secret isolation.

---

## Phase 3: Multimodal AI Matching Engine
**Goal:** Automated CLIP + Gemini + Geo + Temporal candidate matching.
1. Integrate `open_clip` / `transformers` CLIP ViT-B/32 embedding generation service with vector normalization.
2. Integrate Google Gemini API (`google-genai`) structured extraction for brands, colors, marks, and PII redaction.
3. Implement Stage 1 candidate filtering and Stage 2 fusion scoring (`0.40 visual + 0.30 semantic + 0.18 geo + 0.12 temporal`).
4. Build Pytest evaluation suite testing matching precision and threshold behavior.

---

## Phase 4: Agentic Verification & Safe Recovery
**Goal:** End-to-end blind ownership verification and handover orchestration.
1. Build `agent_orchestrator.py` with auditable `agent_runs` traces in Firestore.
2. Implement non-leading question generation from `item_secrets`.
3. Implement semantic answer adjudication, evidence upload verification, and fraud-risk scoring.
4. Implement safe meetup suggestions, 6-digit recovery PIN confirmation, and FCM push dispatch.

---

## Phase 5: Admin Moderation, Security Hardening & E2E QA
**Goal:** Production-ready security posture and full-stack verification.
1. Deploy and test `firestore.rules` and `storage.rules` against Firebase Emulator.
2. Connect frontend services to live FastAPI endpoints (`VITE_API_BASE_URL`).
3. Run full Vitest + Pytest + Playwright/Browser verification across light/dark modes and mobile/desktop breakpoints.
