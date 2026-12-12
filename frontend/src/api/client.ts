import type { ErrorDetail } from './types';

/** An error the API reported, in its standard shape (architecture §6.2). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: ErrorDetail[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const TOKEN_KEY = 'tickethub.token';

/** Called when the API answers 401, so the app can log the user out. */
let onUnauthorized: (() => void) | undefined;
export function setUnauthorizedHandler(handler: (() => void) | undefined): void {
  onUnauthorized = handler;
}

interface ErrorBody {
  error?: { code?: string; message?: string; details?: ErrorDetail[] };
}

export async function apiRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' });
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const init: RequestInit = { method, headers };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetch(`/api${path}`, init);

  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => undefined)) as unknown;
  if (res.ok) return data as T;

  const error = (data as ErrorBody | undefined)?.error;
  if (res.status === 401 && token) onUnauthorized?.();
  if (!error?.code) {
    throw new ApiError(
      res.status,
      'NETWORK_ERROR',
      'The server could not be reached. Please try again.',
    );
  }
  throw new ApiError(
    res.status,
    error.code,
    error.message ?? 'Something went wrong.',
    error.details ?? [],
  );
}
