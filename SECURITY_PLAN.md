# FindBack AI — Security, Privacy & Anti-Fraud Plan

## 1. Core Security Principles

1. **Zero Server Credentials in Client:** Firebase Admin SDK service accounts, `GEMINI_API_KEY`, and CLIP model endpoints exist exclusively on the FastAPI backend. The frontend only receives public `VITE_FIREBASE_*` client config.
2. **Defense-in-Depth AuthN/AuthZ:** Every protected API route verifies the Firebase ID token (`check_revoked=True`) and validates document ownership (`reporterId`, `claimantUid`, `finderUid`, or `admin` custom claim).
3. **Zero-Leakage Verification:** Private finder clues (`item_secrets`) are never serialized to public browse APIs, never included in public match explanations, and never hinted at inside AI-generated challenge questions.

---

## 2. Authentication & Authorization Matrix

| Resource | Unauthenticated | Authenticated User (Non-Owner) | Resource Owner / Participant | Admin (`role=admin`) |
|----------|-----------------|-------------------------------|------------------------------|----------------------|
| Public Item Listing (`items`) | Read (fuzzy location) | Read (fuzzy location) | Read / Update / Archive | Read / Moderate / Hide |
| Item Secrets (`item_secrets`) | Deny | Deny | Owner Only (or Backend) | Audit Read |
| Matches (`matches`) | Deny | Deny | Read / Dismiss (lost or found owner) | Read |
| Verification Case | Deny | Deny | Claimant / Finder scoped view | Full Read & Adjudicate |
| Evidence Uploads | Deny | Deny | Claimant & Finder (via signed URL) | Audit Read |
| Admin Console (`/admin/*`) | Deny | Deny | Deny | Full Access |

---

## 3. Firestore & Storage Security Rules Blueprint

### 3.1 Firestore Rules Highlights
- Direct client writes to `matches`, `verification_cases`, `agent_runs`, and `disputes` are **denied** (`allow write: if false;`)—all state transitions must pass through FastAPI validation, rate-limiting, and AI adjudication.
- `items/{itemId}/item_secrets/{doc}` denies all non-owner client reads and blocks cross-user secret enumeration.
- `notifications/{id}` allows read/mark-read only where `resource.data.recipientUid == request.auth.uid`.

### 3.2 Firebase Storage Rules Highlights
- Enforce `request.resource.size < 10 * 1024 * 1024` (10 MB max) and `request.resource.contentType.matches('image/(jpeg|png|webp)')`.
- Evidence uploads under `evidence/{caseId}/{uid}/` are readable only by `uid` and backend service accounts (never public URLs without signed short-lived tokens).

---

## 4. Privacy & PII Protection

1. **EXIF Metadata Stripping:** FastAPI strips GPS coordinates, camera serials, and timestamps from uploaded item images before writing final assets to Storage.
2. **Fuzzy Public Coordinates:** Public `/items` browse pins apply a deterministic ~150m privacy jitter unless the user explicitly marks a public transit/campus venue, protecting residential addresses.
3. **Automated PII Redaction:** During intake, the Gemini Intake Agent scans `publicDescription` for phone numbers, email addresses, government ID numbers, or card digits and masks them before publication.

---

## 5. Anti-Fraud & Abuse Controls

| Threat | Mitigation |
|--------|------------|
| **Claim Squatting / Brute-Force Guessing** | Max 2 attempts per match; exponential cooldown; challenge questions focus on multi-part non-binary private details. |
| **Prompt Injection via Item Description** | System prompts wrap user-supplied text in strict XML delimiters (`<user_description>`) and enforce JSON schema outputs; adjudicator ignores instruction-like strings inside claimant answers. |
| **Sybil / Mass False Claiming** | `fraudRiskScore` tracks rapid failed verifications across multiple items, flagging accounts automatically to the Admin Suspicious Activity queue. |
| **Unsafe In-Person Handovers** | Platform never exposes home addresses or phone numbers before verification approval; Handover Concierge defaults to verified public safe-exchange zones and requires a 6-digit PIN confirmation. |

---

## 6. Secret & Environment Hygiene

- `.env` files are strictly gitignored; only `.env.example` templates are committed.
- CORS is restricted to explicit allowed frontend origins (`ALLOWED_ORIGINS`).
- Structured logging scrubs `Authorization` headers, tokens, `privateClues`, and user emails.
