export type NodeEnv = 'development' | 'test' | 'production';

export interface Config {
  nodeEnv: NodeEnv;
  port: number;
  databaseUrl: string;
}

/** Thrown when the environment can't produce a valid configuration. */
export class ConfigError extends Error {
  override name = 'ConfigError';
}

export function loadConfig(_env: NodeJS.ProcessEnv): Config {
  throw new Error('Not implemented');
}
