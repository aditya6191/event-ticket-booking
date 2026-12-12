import { Router } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';

describe('app', () => {
  it('H1: GET /api/health answers 200 { status: "ok" }', async () => {
    const res = await request(createApp({ routers: [] })).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('H2: an unknown route answers 404 in the standard error shape', async () => {
    const res = await request(createApp({ routers: [] })).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: expect.any(String) as string, details: [] },
    });
  });

  it('H3: a malformed JSON body answers 400 INVALID_JSON', async () => {
    const res = await request(createApp({ routers: [] }))
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{bad');

    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'INVALID_JSON', details: [] });
  });

  it('H3b: a JSON body over the 100 kB limit answers 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await request(createApp({ routers: [] }))
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ padding: 'x'.repeat(101 * 1024) }));

    expect(res.status).toBe(413);
    expect(res.body.error).toMatchObject({ code: 'PAYLOAD_TOO_LARGE', details: [] });
  });

  it('H4: an unexpected error answers 500 with a generic message and no stack trace', async () => {
    const failing = Router().get('/boom', () => {
      throw new Error('database password is hunter2');
    });
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const res = await request(createApp({ routers: [failing] })).get('/api/boom');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.', details: [] },
    });
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
    expect(logError).toHaveBeenCalled();
    logError.mockRestore();
  });
});
