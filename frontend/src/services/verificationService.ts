import { env, isFirebaseConfigured } from '@/config/env';
import { SAFE_MEETUP_ZONES } from '@/config/constants';
import { DEMO_VERIFICATIONS } from '@/data/demoPreviewData';
import type {
  VerificationAnswer,
  VerificationCase,
  VerificationStatus,
} from '@/types/verification';
import { apiRequest } from './apiClient';

const DEMO_VERIF_KEY = 'findback_demo_verifications_v1';

interface BackendVerificationDto {
  id: string;
  match_id: string;
  lost_report_id: string;
  found_report_id: string;
  claimant_uid: string;
  finder_uid: string;
  item_title: string;
  status: string;
  attempt_count: number;
  max_attempts: number;
  questions: Array<{ id: string; category: string; question_text: string }>;
  summary: {
    advisory_score: number;
    matched_clues: number;
    total_clues: number;
    human_decision_required: boolean;
    summary_text: string;
  } | null;
  recovery_case_id: string | null;
  updated_at: string;
}

interface BackendRecoveryDto {
  id: string;
  verification_request_id: string;
  status: string;
  handover_location: string | null;
  scheduled_at: string | null;
  claimant_consent: boolean;
  finder_consent: boolean;
  contact_unlocked: boolean;
  claimant_confirmed: boolean;
  finder_confirmed: boolean;
}

function mapStatus(verStatus: string, recStatus?: string): VerificationStatus {
  if (recStatus === 'recovered') return 'recovered';
  if (recStatus === 'disputed') return 'disputed';
  if (recStatus === 'handover_scheduled' || recStatus === 'handover_in_progress') {
    return 'handover_scheduled';
  }
  switch (verStatus) {
    case 'approved':
      return 'approved';
    case 'rejected':
      return 'rejected';
    case 'submitted_for_review':
      return 'finder_review';
    default:
      return 'challenge_ready';
  }
}

function mapVerificationDto(
  dto: BackendVerificationDto,
  recovery?: BackendRecoveryDto
): VerificationCase {
  return {
    id: dto.id,
    matchId: dto.match_id,
    itemTitle: dto.item_title,
    lostItemId: dto.lost_report_id,
    foundItemId: dto.found_report_id,
    claimantUid: dto.claimant_uid,
    finderUid: dto.finder_uid,
    status: mapStatus(dto.status, recovery?.status),
    attemptCount: dto.attempt_count,
    maxAttempts: dto.max_attempts,
    questions: dto.questions.map((q) => ({
      id: q.id,
      questionText: q.question_text,
      category: 'distinctive_mark',
    })),
    answers: [],
    evidenceNames: [],
    ownershipConfidence: dto.summary
      ? Number((dto.summary.advisory_score / 100).toFixed(2))
      : undefined,
    aiSummary: dto.summary?.summary_text,
    handover: recovery
      ? {
          safeZoneName: recovery.handover_location ?? SAFE_MEETUP_ZONES[0].name,
          safeZoneCoords: SAFE_MEETUP_ZONES[0].coords,
          scheduledAt: recovery.scheduled_at ?? '',
          claimantConfirmed: recovery.claimant_confirmed,
          finderConfirmed: recovery.finder_confirmed,
          claimantConsent: recovery.claimant_consent,
          finderConsent: recovery.finder_consent,
          contactUnlocked: recovery.contact_unlocked,
        }
      : dto.recovery_case_id
        ? {
            safeZoneName: SAFE_MEETUP_ZONES[0].name,
            safeZoneCoords: SAFE_MEETUP_ZONES[0].coords,
            scheduledAt: '',
            claimantConfirmed: false,
            finderConfirmed: false,
            claimantConsent: false,
            finderConsent: false,
            contactUnlocked: false,
          }
        : undefined,
    updatedAt: dto.updated_at,
  };
}

function useLiveVerificationApi(): boolean {
  return isFirebaseConfigured || env.useLiveBackend;
}

function loadDemoCases(): VerificationCase[] {
  try {
    const raw = localStorage.getItem(DEMO_VERIF_KEY);
    if (raw) return JSON.parse(raw) as VerificationCase[];
  } catch {
    // ignore
  }
  return [...DEMO_VERIFICATIONS];
}

function saveDemoCases(cases: VerificationCase[]): void {
  try {
    localStorage.setItem(DEMO_VERIF_KEY, JSON.stringify(cases));
  } catch {
    // ignore
  }
}

async function resolveRecoveryCaseId(verificationOrRecoveryId: string): Promise<string> {
  const recoveries = await apiRequest<BackendRecoveryDto[]>(
    '/api/recoveries',
    {},
    env.apiOrigin
  );
  const target = recoveries.find(
    (r) =>
      r.verification_request_id === verificationOrRecoveryId ||
      r.id === verificationOrRecoveryId
  );
  if (!target) throw new Error('Recovery case not found');
  return target.id;
}

export const verificationService = {
  async listCases(): Promise<VerificationCase[]> {
    if (useLiveVerificationApi()) {
      const [verifs, recoveries] = await Promise.all([
        apiRequest<BackendVerificationDto[]>('/api/verifications', {}, env.apiOrigin),
        apiRequest<BackendRecoveryDto[]>('/api/recoveries', {}, env.apiOrigin),
      ]);
      const recByVer = new Map(recoveries.map((r) => [r.verification_request_id, r]));
      return verifs.map((v) => mapVerificationDto(v, recByVer.get(v.id)));
    }
    return loadDemoCases();
  },

  async startVerification(matchId: string): Promise<VerificationCase> {
    if (useLiveVerificationApi()) {
      const dto = await apiRequest<BackendVerificationDto>(
        '/api/verifications/request',
        { method: 'POST', body: JSON.stringify({ match_id: matchId }) },
        env.apiOrigin
      );
      return mapVerificationDto(dto);
    }

    const cases = loadDemoCases();
    const existing = cases.find((c) => c.matchId === matchId);
    if (existing) return existing;
    const fallback = DEMO_VERIFICATIONS[0];
    saveDemoCases([fallback, ...cases]);
    return fallback;
  },

  async submitAnswers(
    caseId: string,
    answers: VerificationAnswer[],
    evidenceNames: string[]
  ): Promise<VerificationCase> {
    if (useLiveVerificationApi()) {
      const dto = await apiRequest<BackendVerificationDto>(
        `/api/verifications/${caseId}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({
            answers: answers.map((a) => ({
              question_id: a.questionId,
              response: a.response,
            })),
          }),
        },
        env.apiOrigin
      );
      return mapVerificationDto(dto);
    }

    const cases = loadDemoCases();
    const updated = cases.map((c) => {
      if (c.id !== caseId) return c;
      const nonEmptyCount = answers.filter((a) => a.response.trim().length >= 4).length;
      const confidence = Math.min(0.95, 0.45 + nonEmptyCount * 0.16 + (evidenceNames.length > 0 ? 0.08 : 0));
      return {
        ...c,
        attemptCount: c.attemptCount + 1,
        answers: answers.map((a) => ({ ...a, aiMatchScore: confidence })),
        evidenceNames,
        ownershipConfidence: Number(confidence.toFixed(2)),
        fraudRiskScore: 0.05,
        status: 'finder_review' as const,
        aiSummary:
          'Advisory verification summary generated. Finder or administrator approval is required before handover.',
        updatedAt: new Date().toISOString(),
      };
    });
    saveDemoCases(updated);
    return updated.find((c) => c.id === caseId) ?? cases[0];
  },

  async reviewVerification(
    caseId: string,
    decision: 'approve' | 'reject',
    note = ''
  ): Promise<VerificationCase> {
    if (useLiveVerificationApi()) {
      const dto = await apiRequest<BackendVerificationDto>(
        `/api/verifications/${caseId}/review`,
        { method: 'POST', body: JSON.stringify({ decision, note }) },
        env.apiOrigin
      );
      return mapVerificationDto(dto);
    }

    const cases = loadDemoCases();
    const updated = cases.map((c) =>
      c.id === caseId
        ? {
            ...c,
            status: decision === 'approve' ? ('approved' as const) : ('rejected' as const),
            handover:
              decision === 'approve'
                ? {
                    safeZoneName: SAFE_MEETUP_ZONES[0].name,
                    safeZoneCoords: SAFE_MEETUP_ZONES[0].coords,
                    scheduledAt: new Date(Date.now() + 86400000).toISOString(),
                    confirmationPinPreview: '482910',
                    claimantConfirmed: false,
                    finderConfirmed: false,
                  }
                : undefined,
            updatedAt: new Date().toISOString(),
          }
        : c
    );
    saveDemoCases(updated);
    return updated.find((c) => c.id === caseId) ?? cases[0];
  },

  async scheduleHandover(
    caseId: string,
    handoverLocation: string,
    scheduledAt: string
  ): Promise<VerificationCase> {
    if (useLiveVerificationApi()) {
      const recoveryId = await resolveRecoveryCaseId(caseId);
      await apiRequest<BackendRecoveryDto>(
        `/api/recoveries/${recoveryId}/schedule`,
        {
          method: 'POST',
          body: JSON.stringify({
            handover_location: handoverLocation,
            scheduled_at: scheduledAt,
          }),
        },
        env.apiOrigin
      );
      const all = await this.listCases();
      return all.find((c) => c.id === caseId) ?? all[0];
    }

    const cases = loadDemoCases();
    const updated = cases.map((c) =>
      c.id === caseId
        ? {
            ...c,
            status: 'handover_scheduled' as const,
            handover: {
              ...(c.handover ?? {
                safeZoneCoords: SAFE_MEETUP_ZONES[0].coords,
                claimantConfirmed: false,
                finderConfirmed: false,
              }),
              safeZoneName: handoverLocation,
              scheduledAt,
            },
            updatedAt: new Date().toISOString(),
          }
        : c
    );
    saveDemoCases(updated);
    return updated.find((c) => c.id === caseId) ?? cases[0];
  },

  async setContactConsent(caseId: string, consent: boolean): Promise<VerificationCase> {
    if (useLiveVerificationApi()) {
      const recoveryId = await resolveRecoveryCaseId(caseId);
      await apiRequest<BackendRecoveryDto>(
        `/api/recoveries/${recoveryId}/consent`,
        {
          method: 'POST',
          body: JSON.stringify({ consent }),
        },
        env.apiOrigin
      );
      const all = await this.listCases();
      return all.find((c) => c.id === caseId) ?? all[0];
    }

    const cases = loadDemoCases();
    const updated = cases.map((c) =>
      c.id === caseId
        ? {
            ...c,
            handover: c.handover
              ? {
                  ...c.handover,
                  claimantConsent: consent,
                  contactUnlocked: consent && Boolean(c.handover.finderConsent),
                }
              : undefined,
            updatedAt: new Date().toISOString(),
          }
        : c
    );
    saveDemoCases(updated);
    return updated.find((c) => c.id === caseId) ?? cases[0];
  },

  async reportDispute(caseId: string, reason: string): Promise<VerificationCase> {
    if (useLiveVerificationApi()) {
      const recoveryId = await resolveRecoveryCaseId(caseId);
      await apiRequest<BackendRecoveryDto>(
        `/api/recoveries/${recoveryId}/dispute`,
        {
          method: 'POST',
          body: JSON.stringify({ reason }),
        },
        env.apiOrigin
      );
      const all = await this.listCases();
      return all.find((c) => c.id === caseId) ?? all[0];
    }

    const cases = loadDemoCases();
    const updated = cases.map((c) =>
      c.id === caseId
        ? { ...c, status: 'disputed' as const, updatedAt: new Date().toISOString() }
        : c
    );
    saveDemoCases(updated);
    return updated.find((c) => c.id === caseId) ?? cases[0];
  },

  async confirmRecovery(caseId: string): Promise<VerificationCase> {
    if (useLiveVerificationApi()) {
      const recoveryId = await resolveRecoveryCaseId(caseId);
      await apiRequest<BackendRecoveryDto>(
        `/api/recoveries/${recoveryId}/confirm`,
        { method: 'POST' },
        env.apiOrigin
      );
      const all = await this.listCases();
      return all.find((c) => c.id === caseId) ?? all[0];
    }

    const cases = loadDemoCases();
    const updated = cases.map((c) =>
      c.id === caseId
        ? {
            ...c,
            status: 'recovered' as const,
            handover: c.handover
              ? { ...c.handover, claimantConfirmed: true, finderConfirmed: true }
              : undefined,
            updatedAt: new Date().toISOString(),
          }
        : c
    );
    saveDemoCases(updated);
    return updated.find((c) => c.id === caseId) ?? cases[0];
  },
};
