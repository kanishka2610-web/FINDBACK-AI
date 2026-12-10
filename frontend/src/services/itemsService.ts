import { env, isFirebaseConfigured } from '@/config/env';
import { DEMO_ITEMS } from '@/data/demoPreviewData';
import type { PlatformStats } from '@/types/common';
import type {
  CreateItemPayload,
  ItemCategory,
  ItemFilterQuery,
  ItemReport,
  ItemStatus,
  PaginatedItemReports,
  UpdateItemPayload,
} from '@/types/item';
import { apiRequest } from './apiClient';

const DEMO_ITEMS_STORAGE_KEY = 'findback_demo_items_v1';

export interface BackendReportDto {
  id: string;
  type: 'lost' | 'found';
  reporter_id: string;
  reporter_display_name: string;
  title: string;
  category: ItemCategory;
  public_description: string;
  identifying_marks: string;
  event_timestamp: string;
  location: {
    lat: number;
    lng: number;
    address_label: string;
    fuzzy_radius_meters?: number;
  };
  image_urls: string[];
  status: ItemStatus;
  has_private_clues: boolean;
  is_owner?: boolean;
  private_clues?: Array<{ id: string; label: string; value: string }>;
  created_at: string;
  updated_at: string;
}

interface BackendPaginatedDto {
  items: BackendReportDto[];
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export function mapReport(dto: BackendReportDto): ItemReport {
  return {
    id: dto.id,
    type: dto.type,
    reporterId: dto.reporter_id,
    reporterDisplayName: dto.reporter_display_name,
    title: dto.title,
    category: dto.category,
    publicDescription: dto.public_description,
    identifyingMarks: dto.identifying_marks,
    eventTimestamp: dto.event_timestamp,
    location: {
      lat: dto.location.lat,
      lng: dto.location.lng,
      addressLabel: dto.location.address_label,
      fuzzyRadiusMeters: dto.location.fuzzy_radius_meters ?? 150,
    },
    imageUrls: dto.image_urls,
    aiMetadata: {
      primaryColors: [],
      tags: [dto.category, dto.type],
    },
    status: dto.status,
    hasPrivateClues: dto.has_private_clues,
    isOwner: dto.is_owner,
    privateClues: dto.private_clues,
    isDemo: false,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  };
}

function useBackendReportsApi(): boolean {
  return isFirebaseConfigured || env.useLiveBackend;
}

function loadDemoItems(): ItemReport[] {
  try {
    const raw = localStorage.getItem(DEMO_ITEMS_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as ItemReport[];
  } catch {
    // ignore storage read issues
  }
  return [...DEMO_ITEMS];
}

function saveDemoItems(items: ItemReport[]): void {
  try {
    localStorage.setItem(DEMO_ITEMS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

export const itemsService = {
  async getPublicStats(): Promise<PlatformStats> {
    if (useBackendReportsApi()) {
      try {
        const [lostRes, foundRes, recoveredRes] = await Promise.all([
          apiRequest<BackendPaginatedDto>('/api/reports?type=lost&limit=1', {}, env.apiOrigin),
          apiRequest<BackendPaginatedDto>('/api/reports?type=found&limit=1', {}, env.apiOrigin),
          apiRequest<BackendPaginatedDto>(
            '/api/reports?status=recovered&limit=1',
            {},
            env.apiOrigin
          ),
        ]);
        return {
          activeLostCount: lostRes.total,
          activeFoundCount: foundRes.total,
          verifiedRecoveriesCount: recoveredRes.total,
          medianMatchHours: null,
          isLiveBackend: true,
        };
      } catch {
        // fallback if offline
      }
    }
    return {
      activeLostCount: 0,
      activeFoundCount: 0,
      verifiedRecoveriesCount: 0,
      medianMatchHours: null,
      isLiveBackend: false,
    };
  },

  async listReportsPaginated(filters: ItemFilterQuery = {}): Promise<PaginatedItemReports> {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 9;

    if (useBackendReportsApi()) {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(limit));
      if (filters.type && filters.type !== 'all') params.set('type', filters.type);
      if (filters.category && filters.category !== 'all') params.set('category', filters.category);
      if (filters.search) params.set('search', filters.search);
      if (filters.locationQuery) params.set('location', filters.locationQuery);
      if (filters.dateFrom) params.set('date_from', filters.dateFrom);
      if (filters.dateTo) params.set('date_to', filters.dateTo);
      if (filters.status && filters.status !== 'all') params.set('status', filters.status);
      if (filters.mine) params.set('mine', 'true');

      const res = await apiRequest<BackendPaginatedDto>(
        `/api/reports?${params.toString()}`,
        {},
        env.apiOrigin
      );
      return {
        items: res.items.map(mapReport),
        page: res.page,
        limit: res.limit,
        total: res.total,
        totalPages: res.total_pages,
      };
    }

    const filtered = loadDemoItems().filter((item) => {
      if (filters.type && filters.type !== 'all' && item.type !== filters.type) return false;
      if (filters.category && filters.category !== 'all' && item.category !== filters.category)
        return false;
      if (filters.status && filters.status !== 'all' && item.status !== filters.status)
        return false;
      if (filters.search) {
        const q = filters.search.toLowerCase();
        const matchesText =
          item.title.toLowerCase().includes(q) ||
          item.publicDescription.toLowerCase().includes(q) ||
          item.identifyingMarks.toLowerCase().includes(q) ||
          item.aiMetadata.tags.some((t) => t.toLowerCase().includes(q));
        if (!matchesText) return false;
      }
      if (filters.locationQuery) {
        const lq = filters.locationQuery.toLowerCase();
        if (!item.location.addressLabel.toLowerCase().includes(lq)) return false;
      }
      if (filters.dateFrom) {
        if (new Date(item.eventTimestamp) < new Date(filters.dateFrom)) return false;
      }
      if (filters.dateTo) {
        const endOfDay = new Date(filters.dateTo);
        endOfDay.setHours(23, 59, 59, 999);
        if (new Date(item.eventTimestamp) > endOfDay) return false;
      }
      return true;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const start = (page - 1) * limit;
    return {
      items: filtered.slice(start, start + limit),
      page,
      limit,
      total,
      totalPages,
    };
  },

  async listItems(filters: ItemFilterQuery = {}): Promise<ItemReport[]> {
    const res = await this.listReportsPaginated({ ...filters, limit: filters.limit ?? 50 });
    return res.items;
  },

  async listMyItems(uid: string): Promise<ItemReport[]> {
    if (useBackendReportsApi()) {
      const res = await this.listReportsPaginated({ mine: true, limit: 50 });
      return res.items;
    }
    return loadDemoItems().filter((item) => item.reporterId === uid);
  },

  async getReportById(reportId: string): Promise<ItemReport> {
    if (useBackendReportsApi()) {
      const dto = await apiRequest<BackendReportDto>(
        `/api/reports/${reportId}`,
        {},
        env.apiOrigin
      );
      return mapReport(dto);
    }
    const found = loadDemoItems().find((i) => i.id === reportId);
    if (!found) throw new Error('Report not found');
    return found;
  },

  async createReport(
    payload: CreateItemPayload,
    reporter: { uid: string; displayName: string }
  ): Promise<ItemReport> {
    if (useBackendReportsApi()) {
      const endpoint = payload.type === 'lost' ? '/api/reports/lost' : '/api/reports/found';
      const dto = await apiRequest<BackendReportDto>(
        endpoint,
        {
          method: 'POST',
          body: JSON.stringify({
            title: payload.title,
            category: payload.category,
            public_description: payload.publicDescription,
            identifying_marks: payload.identifyingMarks,
            event_timestamp: payload.eventTimestamp,
            location: {
              lat: payload.location.lat,
              lng: payload.location.lng,
              address_label: payload.location.addressLabel,
            },
            image_urls: payload.imageUrls,
            private_clues: payload.privateClues,
          }),
        },
        env.apiOrigin
      );
      return mapReport(dto);
    }

    const now = new Date().toISOString();
    const created: ItemReport = {
      id: `itm-${payload.type}-${Date.now().toString().slice(-5)}`,
      type: payload.type,
      reporterId: reporter.uid,
      reporterDisplayName: reporter.displayName,
      title: payload.title,
      category: payload.category,
      publicDescription: payload.publicDescription,
      identifyingMarks: payload.identifyingMarks,
      eventTimestamp: payload.eventTimestamp,
      location: { ...payload.location, fuzzyRadiusMeters: 150 },
      imageUrls: payload.imageUrls,
      aiMetadata: {
        primaryColors: [],
        tags: [payload.category, payload.type],
      },
      status: 'open',
      hasPrivateClues: payload.privateClues.length > 0,
      isOwner: true,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
    };

    const existing = loadDemoItems();
    saveDemoItems([created, ...existing]);
    return created;
  },

  async updateReport(reportId: string, patch: UpdateItemPayload): Promise<ItemReport> {
    if (useBackendReportsApi()) {
      const body: Record<string, unknown> = {};
      if (patch.title !== undefined) body.title = patch.title;
      if (patch.category !== undefined) body.category = patch.category;
      if (patch.publicDescription !== undefined)
        body.public_description = patch.publicDescription;
      if (patch.identifyingMarks !== undefined) body.identifying_marks = patch.identifyingMarks;
      if (patch.eventTimestamp !== undefined) body.event_timestamp = patch.eventTimestamp;
      if (patch.status !== undefined) body.status = patch.status;
      if (patch.location !== undefined) {
        body.location = {
          lat: patch.location.lat,
          lng: patch.location.lng,
          address_label: patch.location.addressLabel,
        };
      }
      const dto = await apiRequest<BackendReportDto>(
        `/api/reports/${reportId}`,
        { method: 'PATCH', body: JSON.stringify(body) },
        env.apiOrigin
      );
      return mapReport(dto);
    }

    const updated = loadDemoItems().map((item) =>
      item.id === reportId
        ? { ...item, ...patch, updatedAt: new Date().toISOString() }
        : item
    );
    saveDemoItems(updated);
    const target = updated.find((i) => i.id === reportId);
    if (!target) throw new Error('Report not found');
    return target;
  },

  async deleteReport(reportId: string): Promise<void> {
    if (useBackendReportsApi()) {
      await apiRequest<{ deleted: boolean }>(
        `/api/reports/${reportId}`,
        { method: 'DELETE' },
        env.apiOrigin
      );
      return;
    }
    const next = loadDemoItems().filter((item) => item.id !== reportId);
    saveDemoItems(next);
  },
};
