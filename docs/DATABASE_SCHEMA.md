# FindBack AI — Cloud Firestore & Storage Schema

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ ITEMS : reports
    USERS ||--o{ NOTIFICATIONS : receives
    ITEMS ||--|| ITEM_SECRETS : isolates
    ITEMS ||--o{ MATCHES : participates_as_lost_or_found
    MATCHES ||--o| VERIFICATION_CASES : spawns
    VERIFICATION_CASES ||--o{ AGENT_RUNS : logs
    VERIFICATION_CASES ||--o| DISPUTES : escalates_to
```

---

## 2. Firestore Collections

### 2.1 `users/{uid}`
Stores user profile, role mirror, preferences, and trust metrics.
```json
{
  "uid": "usr_abc123",
  "email": "alex@example.com",
  "displayName": "Alex Rivera",
  "avatarUrl": "https://...",
  "role": "user",
  "status": "active",
  "onboardingCompleted": true,
  "trustScore": 96,
  "notificationPreferences": {
    "pushEnabled": true,
    "emailDigest": true,
    "matchAlerts": true,
    "verificationAlerts": true,
    "recoveryAlerts": true
  },
  "privacySettings": {
    "fuzzyPublicLocation": true,
    "hidePhoneUntilVerified": true,
    "showProfileBadges": true
  },
  "createdAt": "Timestamp",
  "updatedAt": "Timestamp"
}
```
- **Subcollection `users/{uid}/fcmTokens/{tokenId}`:** `{ "token": "string", "platform": "web", "lastSeenAt": "Timestamp" }`.

---

### 2.2 `items/{itemId}`
Publicly queryable report document (strictly excludes secret verification clues).
```json
{
  "id": "itm_1001",
  "type": "lost",
  "reporterId": "usr_abc123",
  "reporterDisplayName": "Alex Rivera",
  "title": "Sony WH-1000XM5 Wireless Headphones",
  "category": "electronics",
  "publicDescription": "Matte black headphones inside gray fabric carrying case.",
  "identifyingMarks": "Small silver scratch on left earcup hinge",
  "eventTimestamp": "Timestamp",
  "location": {
    "lat": 37.7749,
    "lng": -122.4194,
    "geohash": "9q8yyk",
    "addressLabel": "San Francisco Public Library, Civic Center",
    "fuzzyRadiusMeters": 150
  },
  "imageUrls": ["https://storage.googleapis.com/..."],
  "aiMetadata": {
    "brand": "Sony",
    "model": "WH-1000XM5",
    "primaryColors": ["black", "gray"],
    "tags": ["headphones", "audio", "carrying-case"],
    "clipEmbedding": [0.012, -0.044, "...512 floats..."]
  },
  "status": "matching",
  "moderation": {
    "flagged": false,
    "riskScore": 0.04,
    "piiRedacted": true
  },
  "createdAt": "Timestamp",
  "updatedAt": "Timestamp"
}
```

#### Subcollection `items/{itemId}/item_secrets/private`
**Backend-only & owner-only read.** Never returned in browse APIs or list queries.
```json
{
  "privateClues": [
    {
      "id": "clue_1",
      "label": "Inside pocket item",
      "value": "Gold-plated 3.5mm airplane adapter and braided USB-C cable"
    },
    {
      "id": "clue_2",
      "label": "Sticker / customization",
      "value": "Blue geometric mountain sticker inside left cup"
    }
  ],
  "rawContactNote": "Available after 5 PM",
  "updatedAt": "Timestamp"
}
```

---

### 2.3 `matches/{matchId}`
Represents a scored candidate pair between one `lost` item and one `found` item.
```json
{
  "id": "mat_501",
  "lostItemId": "itm_1001",
  "foundItemId": "itm_2045",
  "lostReporterId": "usr_abc123",
  "foundReporterId": "usr_xyz789",
  "overallScore": 0.89,
  "confidenceTier": "high",
  "breakdown": {
    "visual": 0.91,
    "semantic": 0.88,
    "geo": 0.86,
    "temporal": 0.89
  },
  "distanceKm": 0.42,
  "timeDeltaHours": 2.5,
  "aiRationale": [
    "Visual CLIP similarity (91%) matches matte black over-ear silhouette and gray shell case.",
    "Brand/model attributes align (Sony WH-1000XM5).",
    "Reported found 420 meters away, 2.5 hours after last seen."
  ],
  "status": "verification_pending",
  "verificationCaseId": "ver_901",
  "createdAt": "Timestamp",
  "updatedAt": "Timestamp"
}
```

---

### 2.4 `verification_cases/{caseId}`
Tracks challenge-response ownership verification and handover state.
```json
{
  "id": "ver_901",
  "matchId": "mat_501",
  "lostItemId": "itm_1001",
  "foundItemId": "itm_2045",
  "claimantUid": "usr_abc123",
  "finderUid": "usr_xyz789",
  "status": "submitted",
  "attemptCount": 1,
  "maxAttempts": 2,
  "questions": [
    {
      "id": "q1",
      "questionText": "What non-standard items, if any, were stored inside the headphone case pocket?",
      "category": "contents"
    },
    {
      "id": "q2",
      "questionText": "Describe any sticker, engraving, or personalized mark inside the earcups or band.",
      "category": "distinctive_mark"
    },
    {
      "id": "q3",
      "questionText": "What color or condition is the zipper pull or carrying strap?",
      "category": "visual_detail"
    }
  ],
  "answers": [
    {
      "questionId": "q1",
      "response": "A gold airline jack adapter and braided USB-C cord",
      "aiMatchScore": 0.94
    }
  ],
  "evidenceUrls": ["https://storage.googleapis.com/.../receipt.jpg"],
  "adjudication": {
    "ownershipConfidence": 0.91,
    "fraudRiskScore": 0.06,
    "aiSummary": "Claimant accurately identified hidden case contents and sticker placement.",
    "decidedBy": "agent_adjudicator"
  },
  "handover": {
    "safeZoneName": "SF Civic Center Transit Security Desk",
    "safeZoneCoords": { "lat": 37.7795, "lng": -122.4141 },
    "scheduledAt": "Timestamp",
    "pinHash": "sha256_hashed_6_digit_pin",
    "claimantConfirmed": false,
    "finderConfirmed": false
  },
  "createdAt": "Timestamp",
  "updatedAt": "Timestamp"
}
```

---

### 2.5 `notifications/{notificationId}`
```json
{
  "id": "ntf_3001",
  "recipientUid": "usr_abc123",
  "type": "match_found",
  "title": "91% Match Found for Your Sony Headphones",
  "body": "A matching item was reported 420m from Main Library. Start verification to claim.",
  "relatedEntityType": "match",
  "relatedEntityId": "mat_501",
  "read": false,
  "pushDispatched": true,
  "createdAt": "Timestamp"
}
```

---

### 2.6 `agent_runs/{runId}` & `disputes/{disputeId}`
- **`agent_runs/{runId}`:** Immutable audit log of AI agent workflow steps (`triggerType`, `targetId`, `steps[]` with `agentName`, `latencyMs`, `outcome`, `createdAt`).
- **`disputes/{disputeId}`:** Escalated verification disputes (`caseId`, `openedByUid`, `reason`, `status: "open" | "under_review" | "resolved"`, `adminResolutionNote`, `resolvedByAdminUid`).

---

## 3. Recommended Firestore Composite Indexes

| Collection | Fields | Purpose |
|------------|--------|---------|
| `items` | `type ASC, status ASC, category ASC, createdAt DESC` | Browse & AI candidate recall |
| `items` | `reporterId ASC, type ASC, createdAt DESC` | User Dashboard reports |
| `matches` | `lostReporterId ASC, updatedAt DESC` | Claimant match inbox |
| `matches` | `foundReporterId ASC, updatedAt DESC` | Finder match inbox |
| `notifications` | `recipientUid ASC, read ASC, createdAt DESC` | Unread badge & Notification Center |
| `verification_cases` | `claimantUid ASC, status ASC, updatedAt DESC` | Verification Center |

---

## 4. Firebase Storage Bucket Structure

```text
gs://<project-bucket>/
├── items/{uid}/{itemId}/
│   ├── original_0.webp        # EXIF-stripped item photo
│   └── thumb_0.webp           # 400px thumbnail for feed cards
├── evidence/{caseId}/{uid}/
│   └── proof_0.webp           # Private verification evidence (restricted ACL)
└── avatars/{uid}/
    └── profile.webp
```
