import { env } from '@/config/env';
import type { ApiResponse } from '@/types/common';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 500, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

type TokenProvider = (forceRefresh?: boolean) => Promise<string | null>;

let tokenProvider: TokenProvider | null = null;

export function registerAuthTokenProvider(provider: TokenProvider): void {
  tokenProvider = provider;
}

async function performFetch(
  path: string,
  options: RequestInit,
  forceRefresh: boolean,
  baseUrl: string = env.apiBaseUrl
): Promise<Response> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (tokenProvider) {
    const token = await tokenProvider(forceRefresh);
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  return fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  baseUrl: string = env.apiBaseUrl
): Promise<T> {
  let response = await performFetch(path, options, false, baseUrl);

  // If Firebase token expired mid-session, force-refresh once and retry
  if (response.status === 401 && tokenProvider) {
    response = await performFetch(path, options, true, baseUrl);
  }

  if (!response.ok) {
    let errorMessage = `Request failed with status ${response.status}`;
    let errorCode = 'HTTP_ERROR';
    try {
      const payload = (await response.json()) as {
        error?: { message?: string; code?: string };
        detail?: { message?: string; code?: string } | string;
      };
      if (payload.error?.message) errorMessage = payload.error.message;
      if (payload.error?.code) errorCode = payload.error.code;
      if (typeof payload.detail === 'object' && payload.detail?.message) {
        errorMessage = payload.detail.message;
        if (payload.detail.code) errorCode = payload.detail.code;
      }
    } catch {
      // keep default message if non-JSON
    }
    throw new ApiError(errorMessage, response.status, errorCode);
  }

  const json = (await response.json()) as ApiResponse<T>;
  return json.data;
}
