import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config.js';

const validEnv = {
  NODE_ENV: 'development',
  PORT: '3000',
  DATABASE_URL: 'postgresql://ticketing:ticketing@localhost:5433/ticketing_dev',
  JWT_SECRET: 'a-development-secret-of-at-least-32-chars',
  BCRYPT_COST: '12',
};

function expectConfigError(env: NodeJS.ProcessEnv, mentioning: string) {
  expect(() => loadConfig(env)).toThrow(ConfigError);
  expect(() => loadConfig(env)).toThrow(mentioning);
}

describe('loadConfig', () => {
  it('C1: returns a typed config when every variable is valid', () => {
    expect(loadConfig(validEnv)).toEqual({
      nodeEnv: 'development',
      port: 3000,
      databaseUrl: validEnv.DATABASE_URL,
      jwtSecret: validEnv.JWT_SECRET,
      bcryptCost: 12,
    });
  });

  it('D6: reads the optional STATIC_DIR for serving the built frontend', () => {
    expect(loadConfig({ ...validEnv, STATIC_DIR: '../frontend/dist' }).staticDir).toBe(
      '../frontend/dist',
    );
    expect(loadConfig(validEnv).staticDir).toBeUndefined();
  });

  it('C7: fails when JWT_SECRET is shorter than 32 characters', () => {
    expectConfigError({ ...validEnv, JWT_SECRET: 'short' }, 'JWT_SECRET');
  });

  it.each(['3', '16', 'x'])('C8: fails when BCRYPT_COST is %s', (cost) => {
    expectConfigError({ ...validEnv, BCRYPT_COST: cost }, 'BCRYPT_COST');
  });

  it('C2: fails when DATABASE_URL is missing', () => {
    const { DATABASE_URL: _omitted, ...env } = validEnv;
    expectConfigError(env, 'DATABASE_URL');
  });

  it.each(['abc', '0', '70000', '3000.5'])('C3: fails when PORT is %s', (port) => {
    expectConfigError({ ...validEnv, PORT: port }, 'PORT');
  });

  it('C4: fails for an unknown NODE_ENV', () => {
    expectConfigError({ ...validEnv, NODE_ENV: 'staging' }, 'NODE_ENV');
  });

  it('C5: refuses a non-test database when NODE_ENV is test', () => {
    expectConfigError({ ...validEnv, NODE_ENV: 'test' }, '_test');
  });

  it('C8: refuses a test database when NODE_ENV is production', () => {
    expectConfigError(
      {
        ...validEnv,
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@db.example.com/ticketing_test?sslmode=require',
      },
      'production',
    );
  });

  it('C9: accepts a non-test database when NODE_ENV is production', () => {
    const url = 'postgresql://u:p@ep-example.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
    expect(loadConfig({ ...validEnv, NODE_ENV: 'production', DATABASE_URL: url }).databaseUrl).toBe(
      url,
    );
  });

  it('C6: accepts a database whose name ends in _test when NODE_ENV is test', () => {
    const databaseUrl = 'postgresql://ticketing:ticketing@localhost:5433/ticketing_test';
    expect(loadConfig({ ...validEnv, NODE_ENV: 'test', DATABASE_URL: databaseUrl })).toMatchObject({
      nodeEnv: 'test',
      databaseUrl,
    });
  });
});
