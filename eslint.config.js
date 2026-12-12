// ESLint flat config, shared by every package in the workspace.
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  // Generated output, hand-written docs and exported AI histories are never linted.
  globalIgnores([
    '**/dist/',
    '**/coverage/',
    '**/src/generated/',
    '**/playwright-report/',
    '**/test-results/',
    'docs/',
    'prompts/',
  ]),

  // ESLint's recommended JavaScript rules.
  js.configs.recommended,

  // TypeScript rules that use type information, e.g. no-floating-promises catches an
  // async call whose rejection would otherwise be silently lost.
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        // Finds the nearest tsconfig.json for each file, e.g. backend/tsconfig.json.
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // Allow deliberately unused names when they start with an underscore, e.g. Express's
  // four-argument error handler signature `(err, req, res, _next)`.
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' },
      ],
    },
  },

  // Supertest's response body is typed `any`; tests assert on it directly.
  {
    files: ['**/*.test.{ts,tsx}', '**/tests/**/*.ts', '**/e2e/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
    },
  },

  // The frontend runs in the browser.
  { files: ['frontend/**/*.{ts,tsx}'], languageOptions: { globals: globals.browser } },

  // Plain JavaScript config files aren't part of any TypeScript project.
  { files: ['**/*.js'], extends: [tseslint.configs.disableTypeChecked] },

  // Last: turn off every rule that would conflict with Prettier's formatting.
  prettier,
);
