import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import {
  approvalFile,
  blockFile,
  budgetOf,
  DEFAULT_CONFIG,
  gateFile,
  HOST_NAMES,
  HOST_PLACES,
  inStateDir,
  lockedOf,
  padPhase,
  parseApproval,
  parseConfig,
  phaseOfState,
  ppPath,
  reviewFile,
  runFile,
  scopeCommands,
  scopeField,
  scopeHashesOf,
  scopeList,
  signedSimOf,
  simHash,
} from '../src/phase';

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

test('a phase number is two or three digits, with or without "phase-"', () => {
  assert.equal(padPhase('1'), '01');
  assert.equal(padPhase(' phase-007 '), '007');
  assert.equal(padPhase(12), '12');
  for (const bad of ['', 'x', '1234', null, undefined]) {
    assert.throws(() => padPhase(bad), /not a phase number/);
  }
});

test('the state folder is known under every name a file system gives it', () => {
  for (const path of ['.phaseproof/a', '.PhaseProof', '.phaseproof. /a', '.phaseproof::$DATA']) {
    assert.equal(inStateDir(path), true, path);
  }
  assert.equal(inStateDir('phasep~1/x'), true);
  assert.equal(inStateDir('docs/.phaseproof'), false);
});

test('each record has its own file', () => {
  assert.equal(ppPath('/r', 'a'), join('/r', '.phaseproof', 'a'));
  assert.equal(approvalFile('/r', '01'), ppPath('/r', 'approvals', 'phase-01.json'));
  assert.equal(gateFile('/r', '01'), ppPath('/r', 'gates', 'phase-01.json'));
  assert.equal(reviewFile('/r', '01', 'code'), ppPath('/r', 'reviews', 'phase-01-code.md'));
  assert.equal(runFile('/r', '01'), ppPath('/r', 'runs', 'phase-01-checks.json'));
  assert.equal(blockFile('/r', '01'), ppPath('/r', 'blocks', 'phase-01.json'));
});

test('a config keeps unknown keys, and a value of the wrong shape counts as not written', () => {
  assert.deepEqual(parseConfig({ checks: ['a'], later: 1 }), {
    ...DEFAULT_CONFIG,
    checks: ['a'],
    later: 1,
  });
  assert.deepEqual(parseConfig({ checks: 'a', docPaths: [1] }), DEFAULT_CONFIG);
  for (const raw of [null, [], 'x', 3]) assert.deepEqual(parseConfig(raw), DEFAULT_CONFIG);
});

test('the state names a phase only as one to three digits of text', () => {
  assert.equal(phaseOfState({ phase: '01' }), '01');
  for (const raw of [{ phase: 1 }, { phase: 'x' }, {}, null, [], 'x']) {
    assert.equal(phaseOfState(raw), null);
  }
});

test('an approval keeps everything written in it, and what is not an object is none', () => {
  const record = { phase: '01', later: [1] };
  assert.equal(parseApproval(record), record);
  for (const raw of [null, [], 'x', 3]) assert.equal(parseApproval(raw), null);
});

test('locked tests and signed sim files are read only where they are objects', () => {
  assert.deepEqual(lockedOf({ locked: { a: 'x' } }), { a: 'x' });
  assert.deepEqual(lockedOf({ locked: ['x'] }), { 0: 'x' });
  for (const locked of [undefined, null, '', 'abc', 5]) assert.equal(lockedOf({ locked }), null);
  assert.deepEqual(signedSimOf({ proof: { files: { a: 'x' } } }), { a: 'x' });
  for (const proof of [undefined, null, 'x', {}, { files: 'x' }]) {
    assert.equal(signedSimOf({ proof }), null);
  }
  assert.equal(signedSimOf(null), null);
});

test('a scope list is comma separated on the line, or bullets under it', () => {
  const text = [
    '**Locked tests:** `./a.test.mjs`, b.test.mjs (slow), none',
    '**Locked tests:**',
    '',
    '- c.test.mjs',
    '2) d.test.mjs',
    'e.test.mjs',
    '- f.test.mjs',
    '<!-- **Locked tests:** hidden.test.mjs -->',
  ].join('\n');
  assert.deepEqual(scopeList(text, 'Locked tests'), [
    'a.test.mjs',
    'b.test.mjs',
    'c.test.mjs',
    'd.test.mjs',
  ]);
  assert.deepEqual(scopeList(null, 'Locked tests'), []);
});

test('commands are whole lines, so a comma stays in one', () => {
  const text = '**Gate runs:** `node a.js --x=1,2`\n**Gate runs:**\n- npm test\n- none';
  assert.deepEqual(scopeCommands(text, 'Gate runs'), ['node a.js --x=1,2', 'npm test']);
});

test('a scope field is the rest of its line, or null without one', () => {
  assert.equal(scopeField('a\n**Proof:**  required ', 'Proof'), 'required');
  assert.equal(scopeField('**Proof:**', 'Proof'), '');
  assert.equal(scopeField('Proof: required', 'Proof'), null);
});

test('a budget is read in lines and files, with thousands written either way', () => {
  assert.deepEqual(budgetOf('2k lines, 20 files'), { lines: 2000, files: 20 });
  assert.deepEqual(budgetOf('1,500 LOC'), { lines: 1500, files: null });
  assert.deepEqual(budgetOf('1.5 K line / 1 file'), { lines: 1500, files: 1 });
  assert.equal(budgetOf('small'), null);
});

test('a ticked task hashes like an open one, and the raw hash is of the text as written', () => {
  const signed = (text: string) => ({ docs: [{ name: 'tasks.md', text }], locked: [], sim: null });
  const open = scopeHashesOf(signed('- [ ] a\n'));
  const done = scopeHashesOf(signed('- [x] a\r\n'));
  assert.equal(open.folded, done.folded);
  assert.equal(open.folded, sha('tasks.md\n- [ ] a\n'));
  assert.equal(done.raw, sha('tasks.md\n- [x] a\r\n'));
});

test('locked tests and sim files are part of the scope hash', () => {
  const signed = {
    docs: [{ name: 'scope.md', text: 's' }],
    locked: [{ path: 't', digest: 'd' }],
    sim: { 'sim/a': 'h' },
  };
  const expected = sha('scope.md\ns\n---\nlocked t\nd\n---\nsim\n[["sim/a","h"]]');
  assert.equal(scopeHashesOf(signed).folded, expected);
});

test('the hash of sim/ does not depend on the order the files were walked in', () => {
  assert.equal(simHash({ b: '2', a: '1' }), simHash({ a: '1', b: '2' }));
});

test('every tool has a place for its hook config', () => {
  assert.deepEqual(Object.keys(HOST_PLACES), [...HOST_NAMES]);
  assert.equal(HOST_PLACES.copilot.base.version, 1);
});

test('each heading takes only the bullets under it, however often it is repeated', () => {
  const block = '**Locked tests:**\n\n\n- a.js\n- b.js\n\ntext\n- not this\n';
  assert.deepEqual(
    scopeList(block.repeat(3), 'Locked tests'),
    Array(3).fill(['a.js', 'b.js']).flat(),
  );
  assert.deepEqual(scopeList('**Locked tests:**\n**Locked tests:**\n- c.js', 'Locked tests'), [
    'c.js',
  ]);
  assert.deepEqual(scopeList('**Locked tests:**\n\n', 'Locked tests'), []);
});
