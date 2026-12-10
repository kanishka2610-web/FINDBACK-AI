# FindBack AI — System Architecture

> **Tagline:** *"Lost something? Let's bring it back."*
> **Version:** 1.0.0
> **Stack:** React + Vite + TypeScript + Tailwind CSS | Python + FastAPI | Firebase (Auth, Firestore, Storage, FCM) | Google Gemini API | CLIP Embeddings | Leaflet + OpenStreetMap

---

## 1. Executive Summary & Core Workflow

FindBack AI is an AI-powered, trust-first Lost & Found platform that transforms fragmented lost-item postings into a structured, verifiable recovery pipeline. Instead of exposing sensitive item identifiers publicly—where bad actors can falsely claim belongings—FindBack AI combines **multimodal visual-semantic matching** with an **agentic challenge-response verification workflow**.

### Five-Stage Core Workflow
1. **Find (Intake & Enrichment):** Users submit lost or found reports with multi-image uploads, geospatial pins (Leaflet + OpenStreetMap), timestamps, public descriptions, and **private ownership verification clues** (never exposed publicly).
2. **Match (Multimodal AI Fusion):** The backend extracts CLIP image embeddings and Gemini structured attributes, filtering candidates by category, geography, and temporal plausibility before computing a weighted multimodal similarity score and human-readable match rationale.
3. **Verify (Zero-Leakage Ownership Challenge):** An AI Verification Agent generates private challenge questions grounded in the finder's hidden clues and item photos without leaking the answers. The claimant answers privately and optionally attaches proof (receipts, serial numbers, prior photos).
4. **Notify (Event-Driven Alerts):** Firebase Cloud Messaging (FCM) push notifications and real-time Firestore-backed in-app notifications alert owners of high-confidence matches, verification state transitions, and handover messages.
5. **Recover (Safe Handover & Confirmation):** Verified pairs unlock an encrypted/scoped coordination flow proposing safe public meetup zones (police stations, campus security desks, transit hubs) and confirming mutual recovery completion.

---

## 2. High-Level Technical Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend (React + Vite + TypeScript + Tailwind)"]
        UI["Pages & Reusable UI Components"]
        Router["React Router + Protected/Admin Guards"]
        Services["Frontend Service Layer (API + Firebase Client)"]
        Map["Leaflet + OpenStreetMap"]
        FBClient["Firebase Web SDK (Auth, FCM, Client Storage)"]
    end

    subgraph Firebase["Firebase Managed Services"]
        FBAuth["Firebase Authentication (Email/Google OAuth)"]
        Firestore["Cloud Firestore (Reports, Matches, Verifications, Audit)"]
        FBStorage["Firebase Storage (Signed/Scoped Item & Evidence Media)"]
        FCM["Firebase Cloud Messaging (Web Push)"]
    end

    subgraph Backend["Backend (Python + FastAPI)"]
        Gateway["FastAPI Routers & Auth Middleware (JWT Verify)"]
        AgentOrch["Agentic Workflow Orchestrator"]
        MatchEngine["Multimodal Matching Engine"]
        CLIPEng["CLIP Embedding Service (ViT-B/32)"]
        GeminiSvc["Google Gemini API Client (Vision + Reasoning)"]
        VerifySvc["Ownership Verification & Scoring Service"]
        NotifSvc["Notification Dispatcher (FCM + In-App)"]
    end

    UI --> Router --> Services
    Services -->|"ID Token (Bearer JWT)"| Gateway
    Services --> FBClient
    FBClient --> FBAuth
    FBClient --> FBStorage
    FBClient --> FCM
    UI --> Map

    Gateway --> AgentOrch
    AgentOrch --> MatchEngine
    AgentOrch --> VerifySvc
    AgentOrch --> NotifSvc
    MatchEngine --> CLIPEng
    MatchEngine --> GeminiSvc
    VerifySvc --> GeminiSvc

    Gateway -->|"Firebase Admin SDK"| Firestore
    Gateway -->|"Firebase Admin SDK"| FBStorage
    NotifSvc -->|"Firebase Admin SDK"| FCM
    NotifSvc --> Firestore
```

### Architectural Boundaries
- **Zero Admin Secrets in Frontend:** The React frontend only embeds public Firebase Web SDK configuration (`VITE_FIREBASE_*`) and communicates with FastAPI via short-lived Firebase ID tokens (`Authorization: Bearer <idToken>`).
- **Backend-Only AI Keys:** `GEMINI_API_KEY`, CLIP model weights, and Firebase Admin service account credentials reside strictly inside the FastAPI server environment.
- **Strict Public vs. Private Field Separation:** Private finder clues (`privateDetails`) and owner verification secrets (`privateClues`) are stored in protected Firestore subcollections (`item_secrets`) inaccessible to public client queries and stripped from public API responses.

---

## 3. Repository & Folder Structures

### 3.1 Frontend Folder Structure (`frontend/`)

```text
frontend/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
├── .env.example
└── src/
    ├── main.tsx
    ├── App.tsx                       # Router provider, ThemeProvider, AuthProvider, ToastProvider
    ├── index.css                     # Tailwind CSS + Design System CSS variables (light & dark)
    ├── types/
    │   ├── common.ts                 # Pagination, ApiResponse, Theme, Coordinates
    │   ├── user.ts                   # UserProfile, UserPreferences, AuthUser, Role
    │   ├── item.ts                   # ItemReport, ItemCategory, ReportStatus, ReportFormPayload
    │   ├── match.ts                  # MatchCandidate, ScoreBreakdown, MatchStatus
    │   ├── verification.ts           # VerificationCase, VerificationQuestion, EvidenceItem
    │   ├── notification.ts           # AppNotification, NotificationType
    │   └── admin.ts                  # SuspiciousFlag, DisputeCase, AdminMetrics
    ├── config/
    │   ├── env.ts                    # Typed Vite env parser
    │   ├── firebase.ts               # Firebase Web SDK initialization (safe fallback if unconfigured)
    │   └── constants.ts              # Categories, status maps, map defaults
    ├── context/
    │   ├── ThemeContext.tsx          # Light (primary) / Dark theme state + persistence
    │   ├── AuthContext.tsx           # Auth state, Google/Email login, role guards
    │   └── ToastContext.tsx          # Accessible aria-live toast notifications
    ├── services/
    │   ├── apiClient.ts              # Typed fetch wrapper with Bearer token injection & error parsing
    │   ├── authService.ts            # Firebase Auth + backend profile sync
    │   ├── itemsService.ts           # Lost/found CRUD, image upload orchestration, browse queries
    │   ├── matchesService.ts         # Match retrieval, rerun, dismissal
    │   ├── verificationService.ts    # Challenge initiation, answer & evidence submission, handover
    │   ├── notificationsService.ts   # List, mark-read, FCM token registration
    │   └── adminService.ts           # Moderation, disputes, flags, user management
    ├── data/
    │   └── demoPreviewData.ts        # Explicit demo-only fixtures used when backend/Firebase is offline
    ├── hooks/
    │   ├── useDebounce.ts
    │   └── useDocumentTitle.ts
    ├── routes/
    │   ├── AppRouter.tsx             # Lazy-loaded routes + ProtectedRoute + AdminRoute
    │   └── ProtectedRoute.tsx
    ├── components/
    │   ├── layout/
    │   │   ├── Navbar.tsx
    │   │   ├── Sidebar.tsx
    │   │   ├── Footer.tsx
    │   │   └── AppShell.tsx          # Responsive shell combining Navbar + Sidebar + Main
    │   ├── common/
    │   │   ├── StatusBadge.tsx
    │   │   ├── LoadingSkeleton.tsx
    │   │   ├── EmptyState.tsx
    │   │   ├── ConfirmationModal.tsx
    │   │   ├── SearchBar.tsx
    │   │   └── FilterPanel.tsx
    │   ├── items/
    │   │   ├── ItemCard.tsx
    │   │   ├── ImageUploader.tsx
    │   │   └── LocationPicker.tsx    # Interactive Leaflet + OpenStreetMap picker & viewer
    │   ├── matches/
    │   │   └── MatchScoreCard.tsx
    │   └── notifications/
    │       └── NotificationCard.tsx
    ├── pages/
    │   ├── LandingPage.tsx
    │   ├── AuthPage.tsx              # Sign up, Login, Google OAuth, Forgot Password, Profile Setup
    │   ├── DashboardPage.tsx
    │   ├── ReportLostPage.tsx
    │   ├── ReportFoundPage.tsx
    │   ├── BrowseItemsPage.tsx
    │   ├── MatchDetailsPage.tsx
    │   ├── VerificationCenterPage.tsx
    │   ├── NotificationsPage.tsx
    │   ├── ProfileSettingsPage.tsx
    │   └── AdminDashboardPage.tsx
    └── test/
        ├── setup.ts
        ├── StatusBadge.test.tsx
        ├── ItemCard.test.tsx
        ├── MatchScoreCard.test.tsx
        ├── FilterPanel.test.tsx
        └── LandingPage.test.tsx
```

### 3.2 Backend Folder Structure (`backend/`)

```text
backend/
├── pyproject.toml
├── requirements.txt
├── .env.example
├── app/
│   ├── main.py                       # FastAPI app factory, CORS, lifespan, exception handlers
│   ├── core/
│   │   ├── config.py                 # Pydantic Settings (secrets, thresholds, origins)
│   │   ├── firebase.py               # Firebase Admin initialization (Firestore, Auth, Storage, FCM)
│   │   ├── security.py               # Bearer JWT verification, RBAC (user/admin), rate-limiter
│   │   └── logging.py                # Structured JSON logging with PII scrubbing
│   ├── schemas/
│   │   ├── common.py
│   │   ├── user.py
│   │   ├── item.py
│   │   ├── match.py
│   │   ├── verification.py
│   │   ├── notification.py
│   │   └── admin.py
│   ├── api/
│   │   └── v1/
│   │       ├── router.py
│   │       ├── health.py
│   │       ├── auth.py
│   │       ├── items.py
│   │       ├── matches.py
│   │       ├── verifications.py
│   │       ├── notifications.py
│   │       └── admin.py
│   ├── services/
│   │   ├── item_service.py           # Report lifecycle, secret isolation, geospatial bucketing
│   │   ├── storage_service.py        # Signed URLs, MIME/size validation, EXIF stripping
│   │   ├── clip_service.py           # CLIP ViT-B/32 image & text vector generation + cosine sim
│   │   ├── gemini_service.py         # Multimodal extraction, match explanation, Q&A evaluation
│   │   ├── matching_service.py       # Candidate retrieval + weighted fusion scoring
│   │   ├── verification_service.py   # Challenge-response workflow, dispute escalation
│   │   ├── agent_orchestrator.py     # Stateful multi-step agentic recovery workflow
│   │   ├── notification_service.py   # Firestore persistence + FCM multicast delivery
│   │   └── admin_service.py          # Moderation, suspicious activity scoring, dispute resolution
│   └── utils/
│       ├── geo.py                    # Haversine distance, geohash prefixes
│       └── time_decay.py             # Temporal plausibility scoring
└── tests/
    ├── conftest.py
    ├── test_health.py
    ├── test_matching_algorithm.py
    ├── test_verification_flow.py
    ├── test_security_rbac.py
    └── test_agent_orchestrator.py
```

---

## 4. Authentication & Authorization Flows

1. **Identity Provider:** Firebase Authentication handles email/password registration, password resets, and Google OAuth 2.0 sign-in on the client.
2. **Session Sync:** Upon login, the client calls `POST /api/v1/auth/session` with its Firebase ID token. FastAPI verifies the token signature, expiration, and issuer via `firebase_admin.auth.verify_id_token(token, check_revoked=True)`.
3. **Profile Initialization:** First-time users complete onboarding (`displayName`, `phone`, `preferredSafeZone`, notification opt-ins) stored in `users/{uid}`.
4. **Role-Based Access Control (RBAC):**
   - `user` (default): Create lost/found reports, view public reports, participate in matches and verifications for owned/found items, manage own profile.
   - `admin` (Firebase Custom Claim `role: "admin"`): Access `/api/v1/admin/*`, review flagged reports, adjudicate escalated verification disputes, suspend abusive accounts.
5. **Resource Ownership Checks:** FastAPI enforces strict ownership checks (`report.reporterId == current_user.uid`) before revealing private match details, initiating verification, or updating report states.

---

## 5. AI Matching Algorithm

Finding true matches requires combining visual similarity, semantic text alignment, spatial proximity, and temporal causality.

### 5.1 Multimodal Feature Extraction Pipeline (On Report Creation)
1. **Image Processing:** Images are stripped of sensitive EXIF GPS metadata if desired for privacy, validated, and passed to **CLIP (`openai/clip-vit-base-patch32`)** to produce L2-normalized 512-dimensional embeddings (`clipEmbeddings[]`).
2. **Gemini Semantic Enrichment:** Images + user description are sent to **Google Gemini (`gemini-2.5-flash`)** using structured JSON output to extract:
   - Normalized `brand`, `model`, `primaryColors[]`, `material`, `distinctiveMarks[]`, `condition`, and `aiTags[]`.
   - For **Found** reports: Gemini cross-checks `privateDetails` to ensure no private clues accidentally leaked into `publicDescription`.

### 5.2 Candidate Filtering (Stage 1 — Fast Recall)
When a new report $R$ (type `lost` or `found`) is submitted:
- Query opposite-type reports (`found` if $R$ is `lost`, and vice versa) with `status IN ["open", "matching"]`.
- **Category & Subcategory Gate:** Exact category match or compatible parent category.
- **Spatial Filter:** Bounding radius $\le 50\text{ km}$ (configurable; expanded for transit hubs/airports).
- **Temporal Causality Filter:** `foundAt >= lostAt - 24h` (accounts for approximate user time recall) and `|foundAt - lostAt| <= 90 days`.

### 5.3 Weighted Multimodal Fusion Scoring (Stage 2 — Precision)
For each candidate pair $(L, F)$, compute normalized sub-scores in $[0, 1]$:

$$S_{\text{total}}(L, F) = 0.40 \cdot S_{\text{visual}} + 0.30 \cdot S_{\text{semantic}} + 0.18 \cdot S_{\text{geo}} + 0.12 \cdot S_{\text{temporal}}$$

- **$S_{\text{visual}}$ (CLIP Cosine Similarity):** Maximum pairwise cosine similarity across uploaded photos of $L$ and $F$, rescaled from empirical CLIP range $[0.20, 0.90]$ to $[0, 1]$. Fallback weight redistributes to $S_{\text{semantic}}$ if one report lacks photos.
- **$S_{\text{semantic}}$ (Gemini Attribute & Text Alignment):** Weighted comparison of extracted brand/model/color/distinctive features plus Gemini pairwise semantic similarity evaluation.
- **$S_{\text{geo}}$ (Geospatial Decay):** Exponential decay over Haversine distance $d$ (km):
  $$S_{\text{geo}} = \exp\left(-\frac{d}{\lambda_{\text{geo}}}\right), \quad \lambda_{\text{geo}} = 8.0\text{ km}$$
- **$S_{\text{temporal}}$ (Temporal Plausibility):** Higher score when a found report occurs shortly after the lost timestamp:
  $$S_{\text{temporal}} = \exp\left(-\frac{\max(0, \Delta t_{\text{hours}})}{168}\right)$$
  (with a 0.65 penalty multiplier if `foundAt` precedes `lostAt` within the 24h recall buffer).

### 5.4 Thresholds & Explainability
- **High Confidence (`>= 0.78`):** Immediate match creation + push notification + automatic verification readiness.
- **Medium Confidence (`0.60 – 0.77`):** Match surfaced in Match Details with "Possible Match" badge; user can inspect and start verification.
- **Low (`< 0.60`):** Discarded from active match feed.
- **Human-Readable Explanation:** Gemini generates a concise 3-bullet `matchRationale` citing matching visual cues, color/brand overlap, distance (`1.4 km apart`), and time delta (`3 hours later`), **never referencing `privateDetails`**.

---

## 6. Ownership Verification Workflow

To prevent fraudulent claims while minimizing friction for legitimate owners:

```mermaid
stateDiagram-v2
    [*] --> MatchIdentified
    MatchIdentified --> ChallengeGenerated: Owner clicks "Start Verification"
    ChallengeGenerated --> Submitted: Owner answers private questions + optional proof
    Submitted --> AutoVerified: AI Verification Score >= 0.82 & no risk flags
    Submitted --> FinderReview: Score 0.50 - 0.81 (Finder reviews anonymized responses)
    Submitted --> Rejected: Score < 0.50 (Cooldown & retry limit)
    FinderReview --> Approved: Finder confirms ownership
    FinderReview --> Disputed: Finder rejects / flags claim
    AutoVerified --> HandoverScheduled: Unlock safe meetup coordination
    Approved --> HandoverScheduled: Unlock safe meetup coordination
    Disputed --> AdminReview: Escalated to Admin Dashboard
    AdminReview --> HandoverScheduled: Admin approves
    AdminReview --> Rejected: Admin denies & logs risk score
    HandoverScheduled --> Recovered: Dual confirmation code / mutual confirm
    Recovered --> [*]
```

### Zero-Leakage Challenge Design
- Questions are derived from the **finder's `privateDetails`** (e.g., *"What sticker or engraving is on the underside?"*, *"What was inside the inner zippered pocket?"*) and **owner's `privateClues`** (cross-checked in the background).
- Prompts explicitly instruct Gemini **not** to hint at the answer in the question phrasing.
- Rate-limiting allows max **2 verification attempts** per match per user to prevent guessing attacks.

---

## 7. Agentic Workflow Architecture

FindBack AI runs an explicit **Agentic Recovery Orchestrator** (`agent_orchestrator.py`) implemented as a stateful tool-using pipeline with auditable state transitions in Firestore (`agent_runs`):

1. **Intake & Redaction Agent:** Analyzes uploaded images + text; extracts structured metadata; detects and redacts accidental PII (credit card numbers, full ID numbers, home addresses) from public fields; flags suspicious/spam submissions.
2. **Matching & Reasoning Agent:** Runs Stage 1 recall + Stage 2 multimodal fusion; generates transparent match explanations (`matchRationale`) and confidence tiers.
3. **Verification Challenger Agent:** Crafts 3 targeted, non-leading verification questions using the finder's hidden clues and visual anomalies only visible upon close inspection.
4. **Adjudication & Fraud-Guard Agent:** Evaluates claimant answers + uploaded evidence against private ground truth using semantic equivalence (handles phrasing variations like "navy blue" vs "dark blue"), assigns an `ownershipConfidence` score, and computes a `fraudRiskScore` (checking rapid multi-claims, contradictory answers, account age).
5. **Handover Concierge Agent:** Upon approval, suggests 3 nearby verified safe-exchange locations (public transit security desks, campus offices, municipal hubs), schedules a time slot, generates a 6-digit handover confirmation PIN, and tracks final recovery confirmation.

Every agent step logs an immutable trace (`stepName`, `model`, `latencyMs`, `decision`, `timestamp`) for auditability and hackathon transparency.

---

## 8. Notification System

- **Channels:**
  1. **In-App Notification Center:** Real-time Firestore listener (`notifications` collection scoped by `recipientUid`) feeding navbar badge counts and the `/notifications` page.
  2. **Web Push (FCM):** Service worker + `firebase/messaging` registers device tokens to `users/{uid}/fcmTokens/{tokenId}`. FastAPI dispatches push notifications for high-priority events.
- **Event Triggers:**
  - `match.found`: New candidate match above threshold.
  - `verification.challenge_ready`: Questions generated for claimant.
  - `verification.submitted`: Finder alerted to review (if human-in-the-loop required).
  - `verification.approved` / `verification.rejected`: Status update to claimant.
  - `handover.scheduled` / `recovery.confirmed`: Mutual recovery milestones.
  - `admin.alert`: Suspicious activity or dispute escalated.
- **User Preferences:** Users control push vs. in-app toggles and quiet hours in Profile & Settings.

---

## 9. Testing Strategy

| Layer | Framework | Scope & Targets |
|-------|-----------|-----------------|
| **Frontend Unit & Component** | **Vitest + React Testing Library + jsdom** | Reusable components (`StatusBadge`, `ItemCard`, `MatchScoreCard`, `FilterPanel`, `ImageUploader`), form validation, accessibility (`aria-*`, keyboard nav), state transitions. |
| **Frontend Type & Build Gate** | **TypeScript (`tsc --noEmit`) + Vite Build** | Zero `any`, strict interface adherence, bundle integrity. |
| **Backend Unit & API** | **Pytest + FastAPI TestClient + AsyncMock** | Auth token verification, RBAC guards, multimodal fusion math, geo/time decay, challenge generation, PII redaction, state-machine transitions. |
| **AI & Matching Eval Harness** | **Pytest Benchmark Fixture Suite** | Precision@K / Recall@K on curated lost-found synthetic pairs (same item different lighting vs. visually similar decoy items) + zero-leakage prompt audit. |
| **Security & Rules Verification** | **Firebase Emulator + Pytest** | Verify unauthenticated or non-owner reads of `item_secrets` fail; verify EXIF stripping and upload MIME limits. |

---

## 10. Addressing the Seven Hackathon Scoring Parameters

1. **Problem Relevance & Real-World Impact:** Lost-and-found processes at campuses, transit systems, and cities are manual, fragmented, and vulnerable to false claims. FindBack AI solves both discovery (AI matching) and trust (private challenge-response verification + safe public handover).
2. **Innovation & AI / Agentic Depth:** Combines **CLIP visual embeddings** with **Google Gemini multimodal reasoning** and a **5-stage stateful Agentic Workflow** (Intake/Redaction → Matching → Question Generation → Semantic Adjudication → Safe Handover Concierge) with full step-level audit traces.
3. **Technical Architecture & Engineering Quality:** Clean separation between modular React/TypeScript frontend, FastAPI Python backend, Firebase managed persistence/storage/FCM, and strict domain typing (`TypeScript` strict mode + `Pydantic v2` + Python type hints).
4. **Security, Privacy & Anti-Fraud Rigor:** Enforces zero Admin credentials in client code, backend-only AI keys, isolated `item_secrets` subcollections, PII redaction, rate-limited blind verification challenges, and an Admin Fraud & Dispute Console.
5. **UI/UX Design & Accessibility:** Guided by **UI UX Pro Max** (`design-system/findback-ai/MASTER.md`), featuring a cohesive light-first + dark-mode SaaS design system, `Space Grotesk` + `DM Sans` typography, WCAG AA ≥4.5:1 contrast, keyboard navigation, semantic HTML, skeletons, and empty/error states.
6. **Completeness & Verification (Testing):** Dedicated Vitest frontend suite and Pytest backend suite covering business logic, matching math, and security rules—no unverified claims or hidden placeholder-only flows.
7. **Scalability, Maintainability & Demo Readiness:** Modular multi-file architecture, geospatial/category pre-filtering for low-latency matching, clear Demo Preview Mode fallback when live Firebase keys aren't attached, and transparent non-fabricated statistics.
