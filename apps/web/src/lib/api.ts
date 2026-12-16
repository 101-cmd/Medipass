'use client';

/**
 * Typed API client for the MediPass backend.
 *
 * - Same-origin requests through the Next.js proxy (`/api/v1`).
 * - Cookie sessions with automatic one-shot refresh on 401.
 * - Double-submit CSRF header on state-changing requests.
 */

export class ApiError extends Error {
  statusCode: number;
  message: string;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.message = message;
  }
}

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)medipass_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

interface ApiOptions {
  method?: string;
  body?: unknown;
  /** Skip the automatic refresh-and-retry (used by the refresh call itself). */
  skipRefresh?: boolean;
  /** Request body is FormData (file uploads). */
  rawBody?: boolean;
}

let refreshInFlight: Promise<boolean> | null = null;

async function tryRefresh(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch('/api/v1/auth/refresh', {
      method: 'POST',
      credentials: 'same-origin',
    })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        setTimeout(() => {
          refreshInFlight = null;
        }, 100);
      });
  }
  return refreshInFlight;
}

export async function api<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const mutating = method !== 'GET';

  const headers: Record<string, string> = {};
  if (options.body !== undefined && !options.rawBody) {
    headers['Content-Type'] = 'application/json';
  }
  if (mutating) {
    const csrf = readCsrfCookie();
    if (csrf) headers['x-csrf-token'] = csrf;
  }

  const doFetch = () =>
    fetch(`/api/v1${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body:
        options.body === undefined
          ? undefined
          : options.rawBody
            ? (options.body as FormData)
            : JSON.stringify(options.body),
    });

  let res = await doFetch();

  // Access token expired: refresh once and retry.
  if (res.status === 401 && !options.skipRefresh && path !== '/auth/login') {
    const refreshed = await tryRefresh();
    if (refreshed) {
      res = await doFetch();
    }
  }

  if (res.status === 204) return undefined as T;

  let payload: { message?: unknown } | undefined;
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    payload = await res.json().catch(() => undefined);
  }

  if (!res.ok) {
    const message =
      payload?.message === 'string' || typeof payload?.message === 'string'
        ? (payload.message as string)
        : Array.isArray(payload?.message)
          ? (payload.message as string[]).join(' ')
          : 'Request failed';
    throw new ApiError(res.status, message);
  }

  return payload as T;
}

/** Downloads a binary file (e.g. the authorization slip PDF). */
export async function apiDownload(path: string, filename: string): Promise<void> {
  const res = await fetch(`/api/v1${path}`, { credentials: 'same-origin' });
  if (res.status === 401) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      return apiDownload(path, filename);
    }
  }
  if (!res.ok) {
    let message = 'Download failed';
    try {
      const data = (await res.json()) as { message?: string };
      if (data.message) message = data.message;
    } catch {
      /* not json */
    }
    throw new ApiError(res.status, message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
