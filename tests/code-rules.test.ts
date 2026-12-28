import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { field } from '../src/kernel';
import { checked } from './guards';

const root = fileURLToPath(new URL('../', import.meta.url));

// Real files of the source, so that the linter has types for them. Only their text is replaced.
const PURE = 'src/gate/owner.ts';
const IO = 'src/kernel/io/files.ts';
const ENTRY = 'src/entries/bin.ts';

type Sample = { readonly at?: string; readonly by: string; readonly code: string };

const lines = (count: number, text: string): string => `${text}\n`.repeat(count);
const syntax = (code: string, at = PURE): Sample => ({ at, by: 'no-restricted-syntax', code });

// The start of each rule in docs/code-rules.md that is marked "Lint", and code that breaks it.
const SAMPLES: Readonly<Record<string, readonly Sample[]>> = {
  '`const` only': [syntax('let a = 1;'), syntax('var a = 1;'), syntax('for (let i of []) f(i);')],
  'No assignment after creation': [
    syntax('const x = { a: 1 }; x.a = 2;'),
    syntax('const x = { a: 1 }; x.a++;'),
    syntax('const x = { a: 1 }; x.a += 1;'),
    syntax('process.env = {};', ENTRY),
  ],
  'No `Object.assign`': [syntax('const x = {}; Object.assign(x, { a: 1 });')],
  'A function may fill': [
    { by: 'no-param-reassign', code: 'const f = (x: { a: number }): void => { x.a = 1; };' },
  ],
  'No `any`': [
    { by: '@typescript-eslint/no-explicit-any', code: 'const a: any = 1;' },
    { by: '@typescript-eslint/no-non-null-assertion', code: 'const a = [1][0]!;' },
    {
      by: '@typescript-eslint/consistent-type-assertions',
      code: 'const a = JSON as unknown;',
    },
  ],
  'A `switch` over a union': [
    {
      by: '@typescript-eslint/switch-exhaustiveness-check',
      code: "const f = (a: 'x' | 'y'): void => { switch (a) { case 'x': return; } };",
    },
  ],
  'Exported functions': [
    { by: '@typescript-eslint/explicit-module-boundary-types', code: 'export const f = () => 1;' },
  ],
  'Only files in an `io/` folder': [
    ...['node:fs', 'fs', 'node:child_process', 'node:http', 'node:os'].map((name) => ({
      by: 'no-restricted-imports',
      code: `import * as a from '${name}';`,
    })),
    { by: 'no-restricted-imports', code: "import { randomUUID } from 'node:crypto';" },
    { by: 'no-restricted-globals', code: 'const a = process.cwd();' },
    { by: 'no-restricted-globals', code: "const a = fetch('x');" },
    syntax('const a = Date.now();'),
    syntax('const a = new Date();'),
    syntax('const a = Math.random();'),
  ],
  'Data from outside': [syntax("JSON.parse('1');"), syntax("JSON.parse('1');", IO)],
  'Every `catch`': [
    syntax('try { f(); } catch { g(); }'),
    { by: 'no-empty', code: 'try { f(); } catch (error) {}' },
    { by: '@typescript-eslint/no-unused-vars', code: 'try { f(); } catch (error) { g(); }' },
  ],
  'When an error is passed on': [
    {
      by: 'preserve-caught-error',
      code: "try { f(); } catch (error) { throw new Error('x ' + String(error)); }",
    },
  ],
  '`class` only': [syntax('class A {}'), syntax('const a = class {};')],
  'Every promise': [
    {
      by: '@typescript-eslint/no-floating-promises',
      code: 'const f = async (): Promise<void> => {}; f();',
    },
  ],
  '`process.exit` only': [{ at: IO, by: 'no-restricted-properties', code: 'process.exit(1);' }],
  'At most 200 lines': [
    { by: 'max-lines', code: lines(201, 'f();') },
    { by: 'max-lines-per-function', code: `const f = (): void => {\n${lines(40, 'g();')}};` },
    {
      by: 'complexity',
      code: `const f = (a: number): number => ${'a ? 1 : '.repeat(8)} 0;`,
    },
    {
      by: 'max-depth',
      code: `const f = (): void => {${'if (g) {'.repeat(4)}h();${'}'.repeat(5)};`,
    },
    { by: 'max-params', code: 'const f = (a: 1, b: 1, c: 1, d: 1): void => g(a, b, c, d);' },
  ],
  'Named exports only': [syntax('export default 1;')],
  'No file extensions': [
    { by: 'no-restricted-imports', code: "import { a } from './words.ts';" },
    { at: IO, by: 'no-restricted-imports', code: "import { a } from '../text.js';" },
  ],
};

const rulesMarkedLint = (): string[] =>
  readFileSync(join(root, 'docs/code-rules.md'), 'utf8')
    .split('\n')
    .map((line) => line.split('|').map((cell) => cell.trim()))
    .filter((cells) => cells.length === 5 && /^Lint\b/.test(cells[3] ?? ''))
    .map((cells) => cells[1] ?? '');

test('each rule marked "Lint" in docs/code-rules.md has code here that breaks it', () => {
  const rules = rulesMarkedLint();
  const starts = Object.keys(SAMPLES);
  assert.deepEqual(
    rules.filter((rule) => !starts.some((start) => rule.startsWith(start))),
    [],
  );
  assert.deepEqual(
    starts.filter((start) => !rules.some((rule) => rule.startsWith(start))),
    [],
  );
});

type Message = { readonly ruleId: string | null };
type Linter = {
  readonly lintText: (
    code: string,
    where: { readonly filePath: string },
  ) => Promise<readonly { readonly messages: readonly Message[] }[]>;
};
type Eslint = { readonly ESLint: new (options: object) => Linter };

const isEslint = (value: unknown): value is Eslint => typeof field(value, 'ESLint') === 'function';

const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
const isOld = major < 22 || (major === 22 && minor < 18);

test(
  'the linter refuses that code, by the rule meant for it',
  { skip: isOld && 'the lint config needs Node 22.18' },
  async () => {
    const load = createRequire(join(root, 'tooling/package.json'));
    const eslint = checked(load('eslint'), isEslint);
    const linter = new eslint.ESLint({
      cwd: root,
      overrideConfigFile: 'tooling/eslint.config.ts',
      flags: ['unstable_native_nodejs_ts_config'],
      // Where CI is set, the parser reads the file from disk and not the text it is given.
      overrideConfig: {
        languageOptions: { parserOptions: { disallowAutomaticSingleRunInference: true } },
      },
    });
    const refusedBy = async ({ at = PURE, code }: Sample): Promise<readonly (string | null)[]> => {
      const [result] = await linter.lintText(code, { filePath: join(root, at) });
      return (result?.messages ?? []).map((message) => message.ruleId);
    };
    for (const sample of Object.values(SAMPLES).flat()) {
      const found = await refusedBy(sample);
      assert.ok(
        found.includes(sample.by),
        `${sample.by} let this pass: ${sample.code.slice(0, 80)} (${found.join()})`,
      );
    }
    assert.deepEqual(
      await refusedBy(syntax('export const twice = (n: number): number => n * 2;\n')),
      [],
    );
  },
);
