import type { ItemReport } from '@/types/item';
import type { MatchCandidate } from '@/types/match';
import type { VerificationCase } from '@/types/verification';
import type { AppNotification } from '@/types/notification';
import type { UserProfile } from '@/types/user';
import type { AdminReportRow, AdminUserSummary, DisputeCase, SuspiciousActivityItem } from '@/types/admin';

/**
 * Demo-only UI preview fixtures.
 * Used strictly when backend/Firebase environment variables are not configured.
 * Never presented as real live platform metrics.
 */
export const DEMO_USER: UserProfile = {
  uid: 'demo-user-alex',
  email: 'alex.rivera@findback.demo',
  displayName: 'Alex Rivera',
  phone: '+1 (555) 014-8821',
  preferredSafeArea: 'Civic Center / Main Library',
  role: 'user',
  status: 'active',
  onboardingCompleted: true,
  trustScore: 96,
  notificationPreferences: {
    pushEnabled: true,
    emailDigest: true,
    matchAlerts: true,
    verificationAlerts: true,
    recoveryAlerts: true,
  },
  privacySettings: {
    fuzzyPublicLocation: true,
    hidePhoneUntilVerified: true,
    showProfileBadges: true,
  },
  createdAt: '2026-11-18T10:00:00Z',
};

export const DEMO_ADMIN_USER: UserProfile = {
  ...DEMO_USER,
  uid: 'demo-admin-maya',
  email: 'maya.admin@findback.demo',
  displayName: 'Maya Chen (Trust & Safety)',
  role: 'admin',
  trustScore: 100,
};

export const DEMO_ITEMS: ItemReport[] = [
  {
    id: 'itm-lost-101',
    type: 'lost',
    reporterId: 'demo-user-alex',
    reporterDisplayName: 'Alex Rivera',
    title: 'Sony WH-1000XM5 Wireless Headphones',
    category: 'electronics',
    publicDescription:
      'Matte black over-ear noise-cancelling headphones inside a dark gray hard-shell fabric case.',
    identifyingMarks: 'Fine silver scratch near the left swivel hinge.',
    eventTimestamp: '2026-12-09T14:20:00Z',
    location: {
      lat: 37.7791,
      lng: -122.4158,
      addressLabel: 'Main Library, 2nd Floor Quiet Reading Room',
      fuzzyRadiusMeters: 120,
    },
    imageUrls: [
      'https://images.unsplash.com/photo-1618366712010-f4ae9c647dcb?auto=format&fit=crop&w=800&q=80',
    ],
    aiMetadata: {
      brand: 'Sony',
      model: 'WH-1000XM5',
      primaryColors: ['Matte Black', 'Charcoal'],
      tags: ['headphones', 'audio', 'hard-case'],
    },
    status: 'matching',
    hasPrivateClues: true,
    isDemo: true,
    createdAt: '2026-12-09T15:00:00Z',
    updatedAt: '2026-12-09T16:10:00Z',
  },
  {
    id: 'itm-found-202',
    type: 'found',
    reporterId: 'demo-finder-sam',
    reporterDisplayName: 'Samir Patel',
    title: 'Black Over-Ear Headphones in Gray Case',
    category: 'electronics',
    publicDescription:
      'Found unattended on a study table near the south windows in a zippered gray case. Turned in to front security desk.',
    identifyingMarks: 'Minor scuff on left hinge; zipper pull intact.',
    eventTimestamp: '2026-12-09T16:45:00Z',
    location: {
      lat: 37.7784,
      lng: -122.4149,
      addressLabel: 'Civic Center Plaza / Library South Entrance',
      fuzzyRadiusMeters: 150,
    },
    imageUrls: [
      'https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=800&q=80',
    ],
    aiMetadata: {
      brand: 'Sony',
      model: 'WH-1000XM5',
      primaryColors: ['Black', 'Slate Gray'],
      tags: ['headphones', 'wireless', 'case'],
    },
    status: 'verification_pending',
    hasPrivateClues: true,
    isDemo: true,
    createdAt: '2026-12-09T17:05:00Z',
    updatedAt: '2026-12-09T17:15:00Z',
  },
  {
    id: 'itm-lost-103',
    type: 'lost',
    reporterId: 'demo-user-alex',
    reporterDisplayName: 'Alex Rivera',
    title: 'Tan Leather Bifold Wallet',
    category: 'wallets',
    publicDescription:
      'Slim saddle-tan leather wallet with stitched edges. Contains transit card and library pass (no cash value claimed publicly).',
    identifyingMarks: 'Embossed initials on inner fold.',
    eventTimestamp: '2026-12-08T18:10:00Z',
    location: {
      lat: 37.7765,
      lng: -122.4172,
      addressLabel: 'Market St & 8th Transit Concourse',
      fuzzyRadiusMeters: 150,
    },
    imageUrls: [
      'https://images.unsplash.com/photo-1627123424574-724758594e93?auto=format&fit=crop&w=800&q=80',
    ],
    aiMetadata: {
      primaryColors: ['Tan', 'Brown'],
      tags: ['wallet', 'leather', 'bifold'],
    },
    status: 'open',
    hasPrivateClues: true,
    isDemo: true,
    createdAt: '2026-12-08T19:00:00Z',
    updatedAt: '2026-12-08T19:00:00Z',
  },
  {
    id: 'itm-found-204',
    type: 'found',
    reporterId: 'demo-finder-elena',
    reporterDisplayName: 'Elena Rostova',
    title: 'Keychain with Brass Tag & Car Fob',
    category: 'keys',
    publicDescription:
      'Set of three house keys on a brushed steel carabiner with a dark fob and small brass tag.',
    identifyingMarks: 'Engraving on brass tag kept private for verification.',
    eventTimestamp: '2026-12-09T09:15:00Z',
    location: {
      lat: 37.7812,
      lng: -122.4112,
      addressLabel: 'UN Plaza Fountain Bench',
      fuzzyRadiusMeters: 150,
    },
    imageUrls: [
      'https://images.unsplash.com/photo-1582139329536-e7284fece509?auto=format&fit=crop&w=800&q=80',
    ],
    aiMetadata: {
      primaryColors: ['Silver', 'Brass', 'Black'],
      tags: ['keys', 'carabiner', 'fob'],
    },
    status: 'open',
    hasPrivateClues: true,
    isDemo: true,
    createdAt: '2026-12-09T09:40:00Z',
    updatedAt: '2026-12-09T09:40:00Z',
  },
  {
    id: 'itm-found-205',
    type: 'found',
    reporterId: 'demo-user-alex',
    reporterDisplayName: 'Alex Rivera',
    title: 'Navy Canvas Commuter Backpack',
    category: 'bags',
    publicDescription:
      'Weather-resistant navy canvas backpack left on a café patio chair. Contains notebooks (details kept private).',
    identifyingMarks: 'Enamel pin on side strap.',
    eventTimestamp: '2026-12-07T13:00:00Z',
    location: {
      lat: 37.7728,
      lng: -122.4215,
      addressLabel: 'Hayes Valley Coffee Roasters Patio',
      fuzzyRadiusMeters: 150,
    },
    imageUrls: [
      'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=800&q=80',
    ],
    aiMetadata: {
      primaryColors: ['Navy Blue'],
      tags: ['backpack', 'canvas', 'commuter'],
    },
    status: 'recovered',
    hasPrivateClues: true,
    isDemo: true,
    createdAt: '2026-12-07T13:30:00Z',
    updatedAt: '2026-12-08T11:00:00Z',
  },
];

export const DEMO_MATCHES: MatchCandidate[] = [
  {
    id: 'mat-901',
    lostItemId: 'itm-lost-101',
    foundItemId: 'itm-found-202',
    lostItem: DEMO_ITEMS[0],
    foundItem: DEMO_ITEMS[1],
    overallScore: 0.91,
    confidenceTier: 'high',
    breakdown: {
      visual: 0.93,
      semantic: 0.89,
      geo: 0.92,
      temporal: 0.88,
    },
    distanceKm: 0.12,
    timeDeltaHours: 2.4,
    aiRationale: [
      'CLIP visual embeddings align at 93% for matte black over-ear contour and gray fabric shell.',
      'Gemini attribute extraction confirms matching Sony WH-1000XM5 silhouette and left-hinge scuff.',
      'Found 120m from the last-seen library reading room approximately 2.4 hours later.',
    ],
    status: 'verification_pending',
    verificationCaseId: 'ver-701',
    createdAt: '2026-12-09T17:12:00Z',
  },
];

export const DEMO_VERIFICATIONS: VerificationCase[] = [
  {
    id: 'ver-701',
    matchId: 'mat-901',
    itemTitle: 'Sony WH-1000XM5 Wireless Headphones',
    lostItemId: 'itm-lost-101',
    foundItemId: 'itm-found-202',
    claimantUid: 'demo-user-alex',
    finderUid: 'demo-finder-sam',
    status: 'challenge_ready',
    attemptCount: 0,
    maxAttempts: 2,
    questions: [
      {
        id: 'q1',
        questionText:
          'What accessories or personal items were stored inside the inner mesh pocket of the carrying case?',
        category: 'contents',
        hint: 'Be specific about cables, adapters, or small objects.',
      },
      {
        id: 'q2',
        questionText:
          'Describe any custom sticker, decal, or marking located inside the earcups or headband.',
        category: 'distinctive_mark',
        hint: 'Mention color, shape, or placement if applicable.',
      },
      {
        id: 'q3',
        questionText:
          'What are the last 4 characters of the device serial number or Bluetooth pairing name?',
        category: 'purchase_history',
      },
    ],
    answers: [],
    evidenceNames: [],
    updatedAt: '2026-12-09T17:15:00Z',
  },
];

export const DEMO_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'ntf-1',
    recipientUid: 'demo-user-alex',
    type: 'match_found',
    title: '91% AI Match Found — Sony WH-1000XM5 Headphones',
    body: 'A matching pair was reported near Civic Center Library 2.4 hours after your report. Complete verification to unlock handover.',
    relatedPath: '/matches/mat-901',
    read: false,
    createdAt: '2026-12-09T17:13:00Z',
  },
  {
    id: 'ntf-2',
    recipientUid: 'demo-user-alex',
    type: 'verification_update',
    title: 'Verification Challenge Ready',
    body: 'FindBack Verification Agent generated 3 private ownership questions for case #ver-701.',
    relatedPath: '/verification',
    read: false,
    createdAt: '2026-12-09T17:15:00Z',
  },
  {
    id: 'ntf-3',
    recipientUid: 'demo-user-alex',
    type: 'recovery_update',
    title: 'Recovery Confirmed — Navy Canvas Backpack',
    body: 'Both parties confirmed the safe exchange at Hayes Valley. Report archived.',
    relatedPath: '/dashboard',
    read: true,
    createdAt: '2026-12-08T11:05:00Z',
  },
];

export const DEMO_ADMIN_FLAGS: SuspiciousActivityItem[] = [
  {
    id: 'flg-1',
    targetType: 'claim',
    targetId: 'ver-688',
    subjectLabel: 'Repeated failed claims on electronics',
    reason: 'Account attempted 4 separate laptop claims across 24h without valid serial evidence.',
    riskScore: 0.89,
    detectedAt: '2026-12-09T11:20:00Z',
    status: 'open',
  },
  {
    id: 'flg-2',
    targetType: 'report',
    targetId: 'itm-991',
    subjectLabel: 'PII auto-redacted in found ID card report',
    reason: 'Gemini Intake Agent masked license number from public description; awaiting moderator check.',
    riskScore: 0.42,
    detectedAt: '2026-12-09T08:45:00Z',
    status: 'open',
  },
];

export const DEMO_ADMIN_DISPUTES: DisputeCase[] = [
  {
    id: 'dsp-1',
    verificationCaseId: 'ver-672',
    itemTitle: 'Silver MacBook Air 13" (Space Gray Sleeve)',
    claimantName: 'Jordan K.',
    finderName: 'Campus Security Desk B',
    reason: 'Claimant answered 2/3 questions accurately; serial receipt uploaded has partial glare.',
    status: 'under_review',
    createdAt: '2026-12-08T16:30:00Z',
  },
];

export const DEMO_ADMIN_USERS: AdminUserSummary[] = [
  {
    uid: 'demo-user-alex',
    displayName: 'Alex Rivera',
    email: 'alex.rivera@findback.demo',
    role: 'user',
    status: 'active',
    reportsCount: 3,
    trustScore: 96,
    createdAt: '2026-11-18T10:00:00Z',
  },
  {
    uid: 'demo-finder-sam',
    displayName: 'Samir Patel',
    email: 'samir.p@findback.demo',
    role: 'user',
    status: 'active',
    reportsCount: 5,
    trustScore: 99,
    createdAt: '2026-10-04T09:12:00Z',
  },
  {
    uid: 'demo-risk-acct',
    displayName: 'Unverified Claimant #441',
    email: 'claim441@example.test',
    role: 'user',
    status: 'suspended',
    reportsCount: 0,
    trustScore: 28,
    createdAt: '2026-12-08T22:10:00Z',
  },
];

export const DEMO_ADMIN_REPORTS: AdminReportRow[] = DEMO_ITEMS.map((item) => ({
  id: item.id,
  title: item.title,
  type: item.type,
  category: item.category,
  reporterDisplayName: item.reporterDisplayName,
  status: item.status,
  riskScore: item.id === 'itm-found-204' ? 0.18 : 0.04,
  createdAt: item.createdAt,
}));
