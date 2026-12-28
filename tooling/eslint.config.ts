// docs/code-rules.md as a lint config. A rule marked "Lint" there is here, and the reason is there.
import js from '@eslint/js';
import type { Linter } from 'eslint';
import { builtinModules } from 'node:module';
import tseslint from 'typescript-eslint';
import { edgeRules, syntaxRules } from './eslint-rules.ts';
import tsconfig from './tsconfig.json' with { type: 'json' };

// The test files that are typed so far: the same list the compiler reads.
const TESTS = tsconfig.include
  .filter((path) => path.startsWith('../tests/'))
  .map((path) => path.slice('../'.length));

const SIZE: Linter.RulesRecord = {
  'max-lines': ['error', 200],
  'max-lines-per-function': ['error', 40],
  complexity: ['error', 8],
  'max-depth': ['error', 3],
  'max-params': ['error', 3],
};

const TYPES: Linter.RulesRecord = {
  '@typescript-eslint/no-explicit-any': 'error',
  '@typescript-eslint/no-non-null-assertion': 'error',
  '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
  '@typescript-eslint/switch-exhaustiveness-check': 'error',
  '@typescript-eslint/explicit-module-boundary-types': 'error',
  '@typescript-eslint/no-floating-promises': 'error',
  '@typescript-eslint/no-unused-vars': ['error', { caughtErrors: 'all' }],
  'preserve-caught-error': 'error',
  'no-param-reassign': ['error', { props: true }],
  'no-empty': 'error',
  'no-undef': 'off',
  'no-unused-vars': 'off',
};

export default tseslint.config(
  { ignores: ['tooling/node_modules/**'] },
  {
    files: ['src/**/*.ts', 'tooling/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.base],
    linterOptions: { noInlineConfig: true },
    languageOptions: {
      parserOptions: { project: './tooling/tsconfig.json', tsconfigRootDir: process.cwd() },
    },
    rules: { ...SIZE, ...TYPES, 'no-restricted-syntax': ['error', ...syntaxRules({})] },
  },
  {
    files: TESTS,
    extends: [js.configs.recommended, tseslint.configs.base],
    linterOptions: { noInlineConfig: true },
    languageOptions: {
      parserOptions: { project: './tooling/tsconfig.json', tsconfigRootDir: process.cwd() },
    },
    rules: {
      ...TYPES,
      // The runner waits for what test() returns; a test file never does.
      '@typescript-eslint/no-floating-promises': [
        'error',
        { allowForKnownSafeCalls: [{ from: 'package', name: 'test', package: 'node:test' }] },
      ],
      'no-restricted-syntax': ['error', ...syntaxRules({})],
    },
  },
  ...edgeRules(builtinModules),
);
