# FindBack AI — REST API Specification

- **Base URL:** `/api/v1`
- **Authentication:** `Authorization: Bearer <Firebase_ID_Token>` (required for all endpoints except `GET /health`, `GET /stats/public`, and `GET /items` public browse).
- **Content Type:** `application/json` (or `multipart/form-data` for direct media uploads).

---

## Standard Response & Error Envelopes

### Success Envelope
```json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "req_9f2a1c",
    "timestamp": "2026-12-10T06:15:00Z"
  }
}
```

### Error Envelope
```json
{
  "success": false,
  "error": {
    "code": "FORBIDDEN_RESOURCE",
    "message": "You do not have permission to view private verification clues.",
    "details": {}
  }
}
```

| Status | Code | Meaning |
|--------|------|---------|
| `400` | `VALIDATION_ERROR` | Invalid payload or missing required field |
| `401` | `UNAUTHORIZED` | Missing, expired, or revoked Firebase ID token |
| `403` | `FORBIDDEN` | Insufficient role (`admin` required) or non-owner access |
| `404` | `NOT_FOUND` | Report, match, or verification case not found |
| `409` | `CONFLICT` | Duplicate verification claim or invalid state transition |
| `429` | `RATE_LIMITED` | Verification guess limit or API rate limit exceeded |

---

## 1. Health & Public Stats

### `GET /api/v1/health`
Returns backend, Firestore, CLIP model, and Gemini readiness status.

### `GET /api/v1/stats/public`
Returns real aggregated counts from Firestore (`activeLostCount`, `activeFoundCount`, `verifiedRecoveriesCount`, `medianMatchHours`). Returns `0` when database has no records—never fabricated values.

---

## 2. Authentication & Profile

### `POST /api/v1/auth/session`
Verifies Firebase ID token and ensures `users/{uid}` exists.
- **Response:** `UserProfile` (`uid`, `email`, `displayName`, `role`, `onboardingCompleted`, `preferences`).

### `GET /api/v1/users/me`
Returns authenticated user's profile, privacy settings, and notification preferences.

### `PATCH /api/v1/users/me`
Updates `displayName`, `phone`, `preferredSafeArea`, `notificationPreferences`, `privacySettings`.

### `POST /api/v1/users/me/fcm-token`
Registers or refreshes an FCM web push token.
- **Body:** `{ "token": "string", "platform": "web" }`

### `DELETE /api/v1/users/me`
Initiates account deactivation and anonymizes active public metadata.

---

## 3. Item Reports (Lost & Found)

### `POST /api/v1/items`
Creates a lost or found report, strips public PII, stores `privateClues` / `privateDetails` inside `item_secrets`, computes CLIP & Gemini embeddings, and triggers async matching.
- **Body:**
  ```json
  {
    "type": "lost",
    "title": "Black Sony WH-1000XM5 Headphones",
    "category": "electronics",
    "publicDescription": "Matte black over-ear headphones in gray fabric case.",
    "eventTimestamp": "2026-12-09T14:30:00Z",
    "location": {
      "lat": 37.7749,
      "lng": -122.4194,
      "addressLabel": "Main Library, 2nd Floor Study Lounge"
    },
    "identifyingMarks": "Small silver scratch near left hinge",
    "privateSecrets": [
      { "promptHint": "Case contents", "answer": "Braided USB-C cable and airline adapter" }
    ],
    "imageUrls": ["https://storage.googleapis.com/..."]
  }
  ```
- **Response (`201`):** Public `ItemReport` + `matchJobId`.

### `GET /api/v1/items`
Public browse/search with query parameters:
- `type`: `lost | found | all`
- `category`: `electronics | wallets | keys | bags | documents | jewelry | pets | other`
- `q`: keyword search
- `lat`, `lng`, `radiusKm`: geospatial filter
- `dateFrom`, `dateTo`: ISO timestamps
- `status`: `open | matching | verified | recovered`
- `page`, `limit`
- **Security Guarantee:** Never returns `privateSecrets` or reporter private contact info.

### `GET /api/v1/items/mine`
Returns reports created by `current_user.uid` (lost & found).

### `GET /api/v1/items/{itemId}`
Returns public report details. If requester is `reporterId` or `admin`, includes ownership metadata (excluding finder's hidden clues on opposite-type items).

### `PATCH /api/v1/items/{itemId}`
Owner-only update for description, status (`open | archived`), or location.

### `DELETE /api/v1/items/{itemId}`
Owner or admin soft-delete (`status: "removed"`).

### `POST /api/v1/items/upload-url`
Issues a short-lived signed Firebase Storage upload URL after validating MIME type (`image/jpeg`, `image/png`, `image/webp`) and max file size (`10 MB`).

---

## 4. AI Matching

### `GET /api/v1/matches`
Lists all matches involving any report owned by `current_user.uid`.

### `GET /api/v1/matches/{matchId}`
Returns full match detail (`lostItem` public summary, `foundItem` public summary, `overallScore`, `breakdown: { visual, semantic, geo, temporal }`, `aiRationale[]`, `verificationCaseId`).
- **AuthZ:** Only `lostReporterId`, `foundReporterId`, or `admin`.

### `POST /api/v1/matches/{matchId}/dismiss`
Marks a candidate match as `dismissed` by the user with optional reason (`not_my_item`, `wrong_location`).

### `POST /api/v1/items/{itemId}/rematch`
Re-runs the multimodal matching pipeline for a specific report (rate-limited).

---

## 5. Ownership Verification & Recovery

### `POST /api/v1/verifications`
Starts an ownership verification case for a `matchId`. Triggers the Verification Challenger Agent to generate 3 non-leading private questions.
- **Body:** `{ "matchId": "match_123" }`
- **Response (`201`):** `VerificationCase` with `questions[]` (`id`, `questionText`, `expectedFormat`).

### `GET /api/v1/verifications`
Lists verification cases where user is claimant or finder.

### `GET /api/v1/verifications/{caseId}`
Returns case status, questions, anonymized review progress, and handover state (scoped by role in the case).

### `POST /api/v1/verifications/{caseId}/submit`
Claimant submits answers and optional supporting evidence image URLs. Triggers Adjudication Agent.
- **Body:**
  ```json
  {
    "answers": [
      { "questionId": "q1", "response": "There is a blue anime sticker inside the case lid" },
      { "questionId": "q2", "response": "Serial ends in 8842" }
    ],
    "evidenceUrls": ["https://storage.googleapis.com/..."]
  }
  ```

### `POST /api/v1/verifications/{caseId}/finder-decision`
Finder approves or disputes a `finder_review` case.
- **Body:** `{ "decision": "approve | dispute", "note": "string" }`

### `POST /api/v1/verifications/{caseId}/handover`
Schedules or updates safe meetup zone & time slot (only when `status == "approved"` or `"auto_verified"`).

### `POST /api/v1/verifications/{caseId}/confirm-recovery`
Submits the 6-digit handover confirmation PIN or mutual confirmation to close both reports as `recovered`.

---

## 6. Notifications

### `GET /api/v1/notifications`
Paginated list of user notifications (`unreadCount`, `items[]`).

### `PATCH /api/v1/notifications/{notificationId}/read`
Marks a notification as read.

### `POST /api/v1/notifications/read-all`
Marks all user notifications as read.

---

## 7. Admin & Moderation (`role: "admin"` required)

### `GET /api/v1/admin/overview`
Returns platform metrics, queue depths, and suspicious activity summary.

### `GET /api/v1/admin/reports`
Lists all reports with moderation filters (`flagged`, `spam`, `open`).

### `PATCH /api/v1/admin/reports/{itemId}/moderate`
Flags, hides, or restores a report with audit reason.

### `GET /api/v1/admin/disputes`
Lists disputed verification cases and high-fraud-risk claims.

### `POST /api/v1/admin/disputes/{caseId}/resolve`
Admin adjudicates dispute (`approve_claim | reject_claim | ban_claimant`) with mandatory audit note.

### `GET /api/v1/admin/users` & `PATCH /api/v1/admin/users/{uid}/status`
Lists users and toggles `active | suspended`.
