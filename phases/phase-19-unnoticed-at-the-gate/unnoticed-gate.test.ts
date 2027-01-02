// Phase 19, from the user's side: what the gate says about changes that no test notices.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { cliAsync, commitAll, gitProject, PASS, put } from './helpers';

const TEST_COMMAND = 'node test/all.test.js';
const PACKAGE = `${JSON.stringify({ name: 'shop', type: 'module', scripts: { test: TEST_COMMAND } })}\n`;

const PRICE = `export const total = (price, count) => {
  return price * count;
};

export const label = (name) => {
  return name;
};
`;
// Line 2 is tested below. Line 6 is not.
const PRICE_CHANGED = PRICE.replace('price * count', 'price * count + 5').replace(
  'return name;',
  'return name.trim();',
);

const testOf = (expected: number): string => `import assert from 'node:assert/strict';
import { label, total } from '../src/price.js';
assert.equal(total(10, 2), ${expected});
assert.equal(label('tea'), 'tea');
`;

type Files = Readonly<Record<string, string>>;

const write = (root: string, files: Files): void => {
  for (const [file, text] of Object.entries(files)) put(root, file, text);
};

const BEFORE: Files = {
  'package.json': PACKAGE,
  'src/price.js': PRICE,
  'test/all.test.js': testOf(20),
};
const AFTER: Files = { 'src/price.js': PRICE_CHANGED, 'test/all.test.js': testOf(25) };

// The text under one result's heading, up to the next heading or the line of counts.
const under = (heading: string, out: string): string =>
  new RegExp(
    `^${heading}\\b[^\\n]*\\n([\\s\\S]*?)(?=^[A-Z]{3}|^\\d+ noticed|$(?![\\s\\S]))`,
    'm',
  ).exec(out)?.[1] ?? '';

// An approved phase with the change made and a passing code review saved.
const phaseProject = async (t: TestContext, config: object): Promise<string> => {
  const root = gitProject(t, config);
  write(root, BEFORE);
  commitAll(root);
  const approved = await cliAsync(root, 'approve', '01');
  assert.equal(approved.code, 0, approved.err);
  write(root, AFTER);
  put(root, '.phaseproof/reviews/phase-01-code.md', PASS);
  return root;
};

const WITH_KEY = { unnoticed: { test: TEST_COMMAND } };

test('gate: it names each unnoticed change and still closes the phase', async (t) => {
  const root = await phaseProject(t, WITH_KEY);
  const ran = await cliAsync(root, 'unnoticed');
  assert.equal(ran.code, 0, ran.err);
  assert.match(under('UNNOTICED', ran.out), /src\/price\.js:6\b/);
  const gate = await cliAsync(root, 'gate', '01');
  assert.equal(gate.code, 0, gate.err);
  assert.match(gate.out, /no test notices.*src\/price\.js:6\b/i);
  assert.match(gate.out, /gate: PASS/);
});

test('gate: it says when the check was not run, or saw older code', async (t) => {
  const root = await phaseProject(t, WITH_KEY);
  const without = await cliAsync(root, 'gate', '01');
  assert.equal(without.code, 0, without.err);
  assert.match(without.out, /phaseproof unnoticed.*not run/i);

  const again = await phaseProject(t, WITH_KEY);
  assert.equal((await cliAsync(again, 'unnoticed')).code, 0);
  put(again, 'src/price.js', `${PRICE_CHANGED}export const currency = 'EUR';\n`);
  const older = await cliAsync(again, 'gate', '01');
  assert.equal(older.code, 0, older.err);
  assert.match(older.out, /phaseproof unnoticed.*older than the code/i);
});

test('gate: a run with another command or base does not count as the check', async (t) => {
  const root = await phaseProject(t, WITH_KEY);
  const other = await cliAsync(root, 'unnoticed', '--test', 'node -e 0');
  assert.equal(other.code, 0, other.err);
  commitAll(root);
  const later = await cliAsync(root, 'unnoticed', 'HEAD');
  assert.equal(later.code, 0, later.err);
  const gate = await cliAsync(root, 'gate', '01');
  assert.equal(gate.code, 0, gate.err);
  assert.match(gate.out, /phaseproof unnoticed.*not run/i);
});

test('gate: it says how many changes the time limit cut off', async (t) => {
  const root = await phaseProject(t, WITH_KEY);
  assert.equal((await cliAsync(root, 'unnoticed', '--minutes', '0.0001')).code, 0);
  const gate = await cliAsync(root, 'gate', '01');
  assert.equal(gate.code, 0, gate.err);
  assert.match(gate.out, /2 changes not tried/i);
});

test('gate: a project without the key hears nothing about it', async (t) => {
  const root = await phaseProject(t, {});
  const gate = await cliAsync(root, 'gate', '01');
  assert.equal(gate.code, 0, gate.err);
  assert.doesNotMatch(gate.out, /unnoticed|no test notices/i);
});

test('gate: changing the test command after the approval closes it', async (t) => {
  const root = await phaseProject(t, WITH_KEY);
  const file = join(root, '.phaseproof/config.json');
  const text = readFileSync(file, 'utf8');
  assert.match(text, /all\.test\.js/);
  put(root, '.phaseproof/config.json', text.replace(TEST_COMMAND, 'node -e 0'));
  const gate = await cliAsync(root, 'gate', '01');
  assert.equal(gate.code, 1);
  assert.match(gate.err, /changed since phase 01 was approved/);
});
