import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest, TOKEN_KEY } from './client';

function respond(status: number, body?: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('apiRequest', () => {
  it('F7: sends JSON with the stored bearer token', async () => {
    localStorage.setItem(TOKEN_KEY, 'abc');
    const fetchMock = respond(201, { id: '1' });

    await expect(apiRequest('POST', '/events/1/book', { tickets: 2 })).resolves.toEqual({
      id: '1',
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/events/1/book');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"tickets":2}');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer abc');
  });

  it('F8: turns an error body into an ApiError', async () => {
    respond(422, {
      error: { code: 'NOT_ENOUGH_SEATS', message: 'Only 1 seats are left.', details: [] },
    });

    const error = await apiRequest('POST', '/events/1/book', { tickets: 2 }).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      code: 'NOT_ENOUGH_SEATS',
      message: 'Only 1 seats are left.',
    });
  });

  it('F8: copes with a non-JSON error, e.g. the API being down', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Bad gateway', { status: 502 })));
    await expect(apiRequest('GET', '/events')).rejects.toMatchObject({
      status: 502,
      code: 'NETWORK_ERROR',
    });
  });

  it('F9: resolves with nothing on 204', async () => {
    respond(204);
    await expect(apiRequest('DELETE', '/events/1')).resolves.toBeUndefined();
  });
});
