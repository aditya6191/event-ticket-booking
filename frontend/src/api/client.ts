import type { ErrorDetail } from './types';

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

export async function apiRequest<T>(_method: string, _path: string, _body?: unknown): Promise<T> {
  throw new Error('Not implemented');
}
