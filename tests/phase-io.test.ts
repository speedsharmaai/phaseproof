import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  changedLocked,
  changedSim,
  currentPhase,
  findRoot,
  gateRuns,
  isActive,
  loadApproval,
  loadConfig,
  loadState,
  lockedDigest,
  lockedDigests,
  lockedTests,
  phaseDir,
  proofRequired,
  roleCall,
  scopeBudget,
  scopeChanged,
  scopeHash,
  scopeMatches,
  simDigests,
  simZone,
  firstClosed,
  firstEntry,
  hookConfigFiles,
  hostsOther,
  installedFiles,
  installedHosts,
  readHosts,
  reviewRole,
} from '../src/phase/io';
import { textValue } from '../src/kernel';

const project = (files: Record<string, string>) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pp-phase-')));
  for (const [name, text] of Object.entries(files)) write(root, name, text);
  return root;
};
const write = (root: string, name: string, text: string) => {
  mkdirSync(dirname(join(root, name)), { recursive: true });
  writeFileSync(join(root, name), text);
};

const STATE = '.phaseproof/state.json';
const APPROVAL = '.phaseproof/approvals/phase-01.json';
const SCOPE = 'phases/phase-01-a/scope.md';

test('a project is active where it has a state, and is found from any folder below', () => {
  const root = project({ [STATE]: '{"phase":"01","x":1}', 'a/b/c': '' });
  assert.equal(isActive(root), true);
  assert.equal(isActive(''), false);
  assert.equal(findRoot(join(root, 'a', 'b')), root);
  assert.equal(findRoot(undefined), undefined);
  const elsewhere = project({});
  assert.equal(findRoot(elsewhere), elsewhere);
  const deep = join(root, 'a/'.repeat(10_000));
  assert.equal(findRoot(deep), root);
  assert.equal(currentPhase(root), '01');
  assert.deepEqual(loadState(root), { phase: '01', x: 1 });
});

test('a missing or broken config or state is the default, not an error', () => {
  const root = project({ '.phaseproof/config.json': '{', [STATE]: '{' });
  assert.deepEqual(loadConfig(root).checks, []);
  assert.equal(loadState(root), null);
  assert.equal(currentPhase(root), null);
  assert.equal(loadApproval(root, '01'), null);
});

test('a phase folder is found by its number', () => {
  const root = project({ 'phases/phase-01-b/x': '', 'phases/phase-01-a/x': '' });
  assert.equal(phaseDir(root, '01'), join(root, 'phases', 'phase-01-a'));
  assert.equal(phaseDir(root, '02'), null);
  assert.equal(phaseDir(project({}), '01'), null);
});

test('scope lines are read from the phase folder', () => {
  const root = project({
    [SCOPE]: '**Gate runs:** npm test\n**Budget:** 10 lines\n**Proof:** Required\n',
  });
  assert.deepEqual(gateRuns(root, '01'), ['npm test']);
  assert.deepEqual(scopeBudget(root, '01'), { lines: 10, files: null });
  assert.equal(proofRequired(root, '01'), true);
  assert.equal(proofRequired(root, '02'), false);
});

test('a locked test that changed, is gone or is outside is named', () => {
  const root = project({ [SCOPE]: '**Locked tests:** b.test.js, a.test.js\n', 'a.test.js': 'a' });
  assert.deepEqual(lockedTests(root, '01'), ['a.test.js', 'b.test.js']);
  assert.equal(lockedDigest(root, 'b.test.js'), 'missing');
  assert.equal(lockedDigest(root, '../x'), 'outside');
  write(root, APPROVAL, JSON.stringify({ locked: lockedDigests(root, '01') }));
  assert.deepEqual(changedLocked(root, '01'), []);
  write(root, 'a.test.js', 'other');
  assert.deepEqual(changedLocked(root, '01'), ['a.test.js']);
});

test('a scope is changed only where an approval signed another one', () => {
  const root = project({ [SCOPE]: 'one\n' });
  assert.equal(scopeChanged(root, '01'), false);
  write(root, APPROVAL, JSON.stringify({ scopeHash: scopeHash(root, '01') }));
  assert.equal(scopeChanged(root, '01'), false);
  write(root, SCOPE, 'two\n');
  assert.equal(scopeChanged(root, '01'), true);
  assert.equal(scopeHash(root, '02'), null);
  assert.equal(scopeMatches(root, '02', 'x'), false);
});

test('every entry under sim/ is in the digests, and a changed one is named', () => {
  const root = project({ 'sim/a/b.txt': 'x\r\n' });
  assert.deepEqual(Object.keys(simDigests(root)), ['sim/a/b.txt']);
  write(root, APPROVAL, JSON.stringify({ proof: { files: simDigests(root) } }));
  write(root, 'sim/a/b.txt', 'x\n');
  assert.deepEqual(changedSim(root, '01'), []);
  write(root, 'sim/new', '');
  assert.deepEqual(changedSim(root, '01'), ['sim/new']);
  assert.deepEqual(simDigests(project({})), {});
});

test(
  'a link under sim/, and sim/ as a link, are recorded as links',
  {
    skip: process.platform === 'win32',
  },
  () => {
    const root = project({ 'sim/a': '' });
    symlinkSync('a', join(root, 'sim/l'));
    assert.match(textValue(simDigests(root)['sim/l']), /^link:/);
    const other = project({ 'real/a': '' });
    symlinkSync('real', join(other, 'sim'));
    assert.deepEqual(simDigests(other), { sim: 'link' });
  },
);

test('the walk of sim/ stops at its limit and says so', () => {
  const files = Object.fromEntries(Array.from({ length: 1005 }, (_, i) => [`sim/f${i}`, '']));
  const digests = simDigests(project(files));
  assert.equal(digests['sim/...'], 'too-many');
  assert.equal(Object.keys(digests).length, 1001);
});

test('sim/ is open before a proof phase is approved, and closed after', () => {
  const root = project({ [SCOPE]: '**Proof:** required\n', [STATE]: '{"phase":"01"}' });
  assert.equal(simZone(root, 'sim/a'), 'open');
  assert.equal(simZone(root, 'Sim/a'), null);
  assert.equal(simZone(root, 'src/a'), null);
  write(root, APPROVAL, '{}');
  assert.equal(simZone(root, 'Sim/a'), 'signed');
  assert.equal(simZone(root, 'sim/a', null), null);
});

test('an approval file that is not an approval leaves an agent call alone', () => {
  const builder = { subagent_type: 'phaseproof:builder' };
  const root = project({
    '.phaseproof/config.json': '{"roles":{"builder":{"model":"opus"}}}',
    '.phaseproof/approvals/phase-01.json': '[]',
  });
  assert.equal(roleCall(root, builder, { phase: '01' }), null);
  assert.equal(loadApproval(root, '01'), null);
  assert.equal(roleCall(root, builder, { phase: '02' })?.['model'], 'opus');
});

test('the hosts record names the tools and the hook files, and says when it is damaged', (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'phaseproof-hosts-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const record = join(root, '.phaseproof/approvals/hosts.json');
  assert.deepEqual(readHosts(root), { hosts: {}, damaged: false });
  assert.equal(hostsOther(root), false);
  mkdirSync(dirname(record), { recursive: true });
  writeFileSync(record, '{');
  assert.deepEqual(readHosts(root), { hosts: {}, damaged: true });
  assert.equal(hostsOther(root), true);
  const files = [
    { path: 'a.json', kind: 'hooks' },
    { path: 'b.md', kind: 'skill' },
    null,
    { kind: 'hooks' },
  ];
  writeFileSync(record, JSON.stringify({ hosts: { codex: { files }, other: null } }));
  assert.deepEqual(installedHosts(root), ['codex', 'other']);
  assert.deepEqual(hookConfigFiles(root), ['a.json']);
  assert.deepEqual(
    installedFiles({ files }).map((file) => file.path),
    ['a.json', 'b.md'],
  );
  assert.deepEqual(installedFiles(null), []);
});

test('a review role with a first provider closes its review file', (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'phaseproof-first-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, '.phaseproof'), { recursive: true });
  writeFileSync(
    join(root, '.phaseproof/config.json'),
    JSON.stringify({ roles: { 'code-reviewer': { provider: 'codex', model: 'm' } } }),
  );
  assert.equal(reviewRole(root, 'code')?.role, 'code-reviewer');
  assert.equal(reviewRole(root, 'design'), undefined);
  assert.equal(firstEntry(root, 'code')?.provider, 'codex');
  assert.equal(firstEntry(root, 'docs'), null);
  assert.equal(firstClosed(root, '.phaseproof/reviews/phase-01-code.md'), true);
  assert.equal(firstClosed(root, '.phaseproof/reviews/phase-01-docs.md'), false);
  assert.equal(firstClosed(root, 'src/a.js'), false);
});
