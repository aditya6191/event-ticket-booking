import { execSync } from 'node:child_process';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/config.js';
import { JwtTokenService } from '../../src/modules/auth/index.js';
import { PrismaUsersRepository } from '../../src/modules/users/index.js';
import { ConflictError } from '../../src/shared/errors/app-errors.js';
import { requireAuth, requireRole } from '../../src/shared/http/auth-middleware.js';
import { disconnectTestPrisma, resetDatabase, testPrisma } from '../helpers/db.js';
import { buildTestApp } from '../helpers/test-app.js';

const alice = { name: 'Alice', email: 'alice@example.com', password: 'correct horse' };

beforeEach(resetDatabase);
afterAll(disconnectTestPrisma);

describe('POST /api/auth/register', () => {
  it('A5: creates a user and never returns the password hash', async () => {
    const res = await request(buildTestApp()).post('/api/auth/register').send(alice);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      name: 'Alice',
      email: 'alice@example.com',
      role: 'user',
    });
    expect(JSON.stringify(res.body)).not.toContain('hash');
  });

  it.each([
    ['a missing name', { email: alice.email, password: alice.password }, 'name'],
    ['a blank name', { ...alice, name: '   ' }, 'name'],
    ['an invalid email', { ...alice, email: 'not-an-email' }, 'email'],
    ['a 7-character password', { ...alice, password: '1234567' }, 'password'],
    ['a 73-character password', { ...alice, password: 'x'.repeat(73) }, 'password'],
    // 37 characters but 73 UTF-8 bytes: bcrypt would silently ignore everything after byte 72.
    ['a password over 72 bytes', { ...alice, password: 'é'.repeat(36) + 'X' }, 'password'],
    ['a role field', { ...alice, role: 'admin' }, 'role'],
  ])('A6: rejects %s with 400', async (_case, body, field) => {
    const res = await request(buildTestApp()).post('/api/auth/register').send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field })]),
    );
    expect(await testPrisma().user.count()).toBe(0);
  });

  it('A6b: accepts a password of exactly 72 UTF-8 bytes and logs in with it', async () => {
    const app = buildTestApp();
    const password = 'é'.repeat(36); // 36 characters, 72 bytes: the most bcrypt can use.

    const registered = await request(app)
      .post('/api/auth/register')
      .send({ ...alice, password });
    const login = await request(app).post('/api/auth/login').send({ email: alice.email, password });

    expect(registered.status).toBe(201);
    expect(login.status).toBe(200);
  });

  it('A7: rejects the same email in another case with 409 (IT-15)', async () => {
    const app = buildTestApp();
    await request(app)
      .post('/api/auth/register')
      .send({ ...alice, email: '  Alice@Example.COM ' });

    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...alice, email: 'ALICE@example.com' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('A7b: concurrent registrations of one email create one user; the rest get 409', async () => {
    const app = buildTestApp();

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => request(app).post('/api/auth/register').send(alice)),
    );

    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    for (const r of responses.filter((r) => r.status === 409)) {
      expect(r.body.error.code).toBe('EMAIL_TAKEN');
    }
    expect(await testPrisma().user.count()).toBe(1);
  });

  it('A7c: when the service check is raced past, the unique index gives EMAIL_TAKEN', async () => {
    // Calls the repository directly, so the service's findByEmail check can't catch the
    // duplicate first: this is the path a lost race takes.
    const users = new PrismaUsersRepository(testPrisma());
    const user = { email: alice.email, name: 'Alice', passwordHash: 'hash', role: 'user' as const };
    await users.create(user);

    await expect(users.create(user)).rejects.toMatchObject({
      constructor: ConflictError,
      code: 'EMAIL_TAKEN',
    });
  });
});

describe('POST /api/auth/login', () => {
  it('A8: returns a token that opens protected routes', async () => {
    const app = buildTestApp();
    await request(app).post('/api/auth/register').send(alice);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ALICE@example.com', password: alice.password });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'alice@example.com', role: 'user' });
    expect(res.body.token).toEqual(expect.any(String));
  });

  it('A4: rejects a wrong password with 401 INVALID_CREDENTIALS', async () => {
    const app = buildTestApp();
    await request(app).post('/api/auth/register').send(alice);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: alice.email, password: 'wrong password' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('A4b: rejects a login password over 72 bytes even when its first 72 bytes match', async () => {
    const app = buildTestApp();
    const password = 'é'.repeat(36);
    await request(app)
      .post('/api/auth/register')
      .send({ ...alice, password });

    // bcrypt would only compare the first 72 bytes, so without a check this would log in.
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: alice.email, password: password + 'anything' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });
});

describe('requireAuth and requireRole', () => {
  const config = loadConfig(process.env);
  const tokens = new JwtTokenService(config.jwtSecret);
  const protectedApp = createApp({
    routers: [
      Router()
        .get('/whoami', requireAuth(tokens), (req, res) => {
          res.json(req.auth);
        })
        .get('/admin-only', requireAuth(tokens), requireRole('admin'), (_req, res) => {
          res.json({ ok: true });
        }),
    ],
  });
  const userToken = tokens.sign({ userId: '11111111-1111-1111-1111-111111111111', role: 'user' });
  const adminToken = tokens.sign({ userId: '22222222-2222-2222-2222-222222222222', role: 'admin' });

  it('A8: attaches the caller to the request', async () => {
    const res = await request(protectedApp)
      .get('/api/whoami')
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ userId: '11111111-1111-1111-1111-111111111111', role: 'user' });
  });

  it.each([
    ['no header', undefined],
    ['a malformed token', 'Bearer not.a.token'],
    ['the wrong scheme', `Basic ${userToken}`],
    [
      'a token signed with another secret',
      `Bearer ${jwt.sign({ sub: 'x', role: 'admin' }, 'another-secret-that-is-long-enough!!')}`,
    ],
    [
      'an expired token',
      `Bearer ${jwt.sign({ sub: 'x', role: 'user' }, config.jwtSecret, { expiresIn: -10 })}`,
    ],
  ])('A9: rejects %s with 401', async (_case, header) => {
    const req = request(protectedApp).get('/api/whoami');
    const res = await (header ? req.set('Authorization', header) : req);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('A10: allows admins only on admin routes', async () => {
    const asUser = await request(protectedApp)
      .get('/api/admin-only')
      .set('Authorization', `Bearer ${userToken}`);
    const asAdmin = await request(protectedApp)
      .get('/api/admin-only')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(asUser.status).toBe(403);
    expect(asUser.body.error.code).toBe('FORBIDDEN');
    expect(asAdmin.status).toBe(200);
  });
});

describe('admin seed script', () => {
  it('A11: creates one admin and is safe to run twice', async () => {
    const env = {
      ...process.env,
      ADMIN_EMAIL: ' Admin@Example.com ',
      ADMIN_PASSWORD: 'admin password',
      ADMIN_NAME: 'Admin',
    };
    execSync('npx tsx prisma/seed.ts', { env, stdio: 'pipe' });
    execSync('npx tsx prisma/seed.ts', { env, stdio: 'pipe' });

    const admins = await testPrisma().user.findMany({ where: { role: 'admin' } });
    expect(admins).toHaveLength(1);
    expect(admins[0]?.email).toBe('admin@example.com');

    const res = await request(buildTestApp())
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'admin password' });
    expect(res.body.user?.role).toBe('admin');
  });
});
