import { loadTestEnv } from './load-test-env.js';

// Each test worker loads the same environment as the global setup.
loadTestEnv();
