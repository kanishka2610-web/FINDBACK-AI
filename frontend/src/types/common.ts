export type ThemeMode = 'light' | 'dark';

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface LocationData extends Coordinates {
  addressLabel: string;
  fuzzyRadiusMeters?: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: {
    requestId: string;
    timestamp: string;
  };
}

export interface PlatformStats {
  activeLostCount: number;
  activeFoundCount: number;
  verifiedRecoveriesCount: number;
  medianMatchHours: number | null;
  isLiveBackend: boolean;
}
