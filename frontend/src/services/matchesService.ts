import { env, isFirebaseConfigured } from '@/config/env';
import { DEMO_MATCHES } from '@/data/demoPreviewData';
import type { ItemReport } from '@/types/item';
import type { MatchCandidate, MatchConfidenceTier, MatchStatus } from '@/types/match';
import { apiRequest } from './apiClient';
import { itemsService, mapReport, type BackendReportDto } from './itemsService';

const DEMO_DISMISSED_KEY = 'findback_demo_dismissed_matches';

interface BackendMatchRecordDto {
  id: string;
  lost_report_id: string;
  found_report_id: string;
  lost_reporter_id: string;
  found_reporter_id: string;
  lost_title: string;
  found_title: string;
  category: string;
  scores: {
    image_similarity: number;
    description_similarity: number;
    location_similarity: number;
    timestamp_similarity: number;
  };
  final_score: number;
  match_category: string;
  distance_km: number;
  time_delta_hours: number | null;
  match_reasons: string[];
  status: string;
  lost_report?: BackendReportDto | null;
  found_report?: BackendReportDto | null;
  created_at: string;
}

function mapConfidenceTier(category: string, score: number): MatchConfidenceTier {
  if (category === 'strong_potential_match' || score >= 85) return 'high';
  if (category === 'good_potential_match' || score >= 50) return 'medium';
  return 'low';
}

function mapStatus(raw: string): MatchStatus {
  if (raw === 'dismissed') return 'dismissed';
  if (raw === 'accepted') return 'verification_pending';
  return 'pending_review';
}

async function hydrateMatchDto(
  dto: BackendMatchRecordDto,
  reportCache?: Map<string, Promise<ItemReport>>
): Promise<MatchCandidate> {
  const fetchReport = (id: string): Promise<ItemReport> => {
    if (!reportCache) return itemsService.getReportById(id);
    const cached = reportCache.get(id);
    if (cached) return cached;
    const promise = itemsService.getReportById(id);
    reportCache.set(id, promise);
    return promise;
  };
  const [lostItem, foundItem] = await Promise.all([
    dto.lost_report ? Promise.resolve(mapReport(dto.lost_report)) : fetchReport(dto.lost_report_id),
    dto.found_report ? Promise.resolve(mapReport(dto.found_report)) : fetchReport(dto.found_report_id),
  ]);
  return {
    id: dto.id,
    lostItemId: dto.lost_report_id,
    foundItemId: dto.found_report_id,
    lostItem,
    foundItem,
    overallScore: Number((dto.final_score / 100).toFixed(2)),
    confidenceTier: mapConfidenceTier(dto.match_category, dto.final_score),
    breakdown: {
      visual: Number((dto.scores.image_similarity / 100).toFixed(2)),
      semantic: Number((dto.scores.description_similarity / 100).toFixed(2)),
      geo: Number((dto.scores.location_similarity / 100).toFixed(2)),
      temporal: Number((dto.scores.timestamp_similarity / 100).toFixed(2)),
    },
    distanceKm: dto.distance_km,
    timeDeltaHours: dto.time_delta_hours ?? 0,
    aiRationale: dto.match_reasons,
    status: mapStatus(dto.status),
    createdAt: dto.created_at,
  };
}

function useLiveMatchesApi(): boolean {
  return isFirebaseConfigured || env.useLiveBackend;
}

function getDismissedIds(): string[] {
  try {
    const raw = localStorage.getItem(DEMO_DISMISSED_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export const matchesService = {
  async runMatching(reportId: string): Promise<number> {
    if (useLiveMatchesApi()) {
      const res = await apiRequest<{ count: number }>(
        `/api/matches/run/${reportId}`,
        { method: 'POST' },
        env.apiOrigin
      );
      return res.count;
    }
    return DEMO_MATCHES.length;
  },

  async listMatches(): Promise<MatchCandidate[]> {
    if (useLiveMatchesApi()) {
      const res = await apiRequest<{ items: BackendMatchRecordDto[] }>(
        '/api/matches?include_reports=true',
        {},
        env.apiOrigin
      );
      const reportCache = new Map<string, Promise<ItemReport>>();
      return Promise.all(res.items.map((item) => hydrateMatchDto(item, reportCache)));
    }

    const dismissed = getDismissedIds();
    return DEMO_MATCHES.map((m) =>
      dismissed.includes(m.id) ? { ...m, status: 'dismissed' } : m
    );
  },

  async getMatchById(matchId: string): Promise<MatchCandidate | null> {
    if (useLiveMatchesApi()) {
      const dto = await apiRequest<BackendMatchRecordDto>(
        `/api/matches/${matchId}?include_reports=true`,
        {},
        env.apiOrigin
      );
      return hydrateMatchDto(dto);
    }

    const all = await this.listMatches();
    return all.find((m) => m.id === matchId) ?? null;
  },

  async dismissMatch(matchId: string): Promise<void> {
    if (useLiveMatchesApi()) {
      await apiRequest<BackendMatchRecordDto>(
        `/api/matches/${matchId}/dismiss`,
        { method: 'POST' },
        env.apiOrigin
      );
      return;
    }
    const current = getDismissedIds();
    if (!current.includes(matchId)) {
      localStorage.setItem(DEMO_DISMISSED_KEY, JSON.stringify([...current, matchId]));
    }
  },
};
