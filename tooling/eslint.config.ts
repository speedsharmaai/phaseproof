// docs/code-rules.md as a lint config. A rule marked "Lint" there is here, and the reason is there.
import js from '@eslint/js';
import type { Linter } from 'eslint';
import { builtinModules } from 'node:module';
import tseslint from 'typescript-eslint';
import { edgeRules, syntaxRules } from './eslint-rules.ts';
import { JAVASCRIPT_FOLDERS } from './graph.ts';

// Source that is still JavaScript, from the list the graph check uses.
const STILL_JAVASCRIPT = JAVASCRIPT_FOLDERS.map((folder) => `src/${folder}/**/*.mjs`);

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
  { ignores: [...STILL_JAVASCRIPT, 'tooling/node_modules/**'] },
  {
    files: ['src/**/*.ts', 'tooling/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.base],
    linterOptions: { noInlineConfig: true },
    languageOptions: {
      parserOptions: { project: './tooling/tsconfig.json', tsconfigRootDir: process.cwd() },
    },
    rules: { ...SIZE, ...TYPES, 'no-restricted-syntax': ['error', ...syntaxRules({})] },
  },
  ...edgeRules(builtinModules),
);
