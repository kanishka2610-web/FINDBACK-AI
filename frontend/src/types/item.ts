import type { LocationData } from './common';

export type ItemType = 'lost' | 'found';

export type ItemCategory =
  | 'electronics'
  | 'mobile_phones'
  | 'wallets'
  | 'documents'
  | 'bags'
  | 'jewellery'
  | 'clothing'
  | 'keys'
  | 'accessories'
  | 'other';

export type ItemStatus =
  | 'open'
  | 'matching'
  | 'verification_pending'
  | 'verified'
  | 'recovered'
  | 'flagged'
  | 'archived';

export interface PrivateSecretClue {
  id: string;
  label: string;
  value: string;
}

export interface ItemAIMetadata {
  brand?: string;
  model?: string;
  primaryColors: string[];
  tags: string[];
}

export interface ItemReport {
  id: string;
  type: ItemType;
  reporterId: string;
  reporterDisplayName: string;
  title: string;
  category: ItemCategory;
  publicDescription: string;
  identifyingMarks: string;
  eventTimestamp: string;
  location: LocationData;
  imageUrls: string[];
  aiMetadata: ItemAIMetadata;
  status: ItemStatus;
  hasPrivateClues: boolean;
  isOwner?: boolean;
  privateClues?: PrivateSecretClue[];
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateItemPayload {
  type: ItemType;
  title: string;
  category: ItemCategory;
  publicDescription: string;
  identifyingMarks: string;
  eventTimestamp: string;
  location: LocationData;
  imageUrls: string[];
  privateClues: PrivateSecretClue[];
}

export interface UpdateItemPayload {
  title?: string;
  category?: ItemCategory;
  publicDescription?: string;
  identifyingMarks?: string;
  eventTimestamp?: string;
  location?: LocationData;
  status?: ItemStatus;
}

export interface ItemFilterQuery {
  type?: ItemType | 'all';
  category?: ItemCategory | 'all';
  search?: string;
  locationQuery?: string;
  dateFrom?: string;
  dateTo?: string;
  status?: ItemStatus | 'all';
  mine?: boolean;
  page?: number;
  limit?: number;
}

export interface PaginatedItemReports {
  items: ItemReport[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
