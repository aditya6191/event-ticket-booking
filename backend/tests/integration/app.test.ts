import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

describe('serving the built frontend (deploy spec)', () => {
  const staticDir = mkdtempSync(join(tmpdir(), 'spa-'));
  mkdirSync(join(staticDir, 'assets'));
  writeFileSync(join(staticDir, 'index.html'), '<div id="root">spa</div>');
  writeFileSync(join(staticDir, 'assets', 'app.js'), 'console.log("app")');
  const app = createApp({ routers: [], staticDir });

  it('D1: GET / answers the React app', async () => {
    const res = await request(app).get('/');

    expect(res.status).toBe(200);
    expect(res.text).toContain('spa');
  });

  it('D2: GET a built asset answers the file', async () => {
    const res = await request(app).get('/assets/app.js');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
    expect(res.text).toContain('console.log');
  });

  it('D3: a client-side route answers index.html so React Router can handle it', async () => {
    const res = await request(app).get('/bookings');

    expect(res.status).toBe(200);
    expect(res.text).toContain('spa');
  });

  it('D4: an unknown API path is still a JSON 404', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('D5: without staticDir, GET / is the JSON 404 as before', async () => {
    const res = await request(createApp({ routers: [] })).get('/');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
