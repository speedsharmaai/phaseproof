// Every command the tests and the golden recordings ran through the gate, with the verdict 1.0.3
// gave it. A change here is a change in what phaseproof refuses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { judge } from '../src/hosts/io';
import { approvedProject } from './helpers';

const { reasons, rows } = JSON.parse(
  readFileSync(new URL('fixtures/gate/commands.json', import.meta.url), 'utf8'),
);
const OTHERS = ['codex', 'copilot', 'gemini', 'antigravity'];
const expected = (at) => (at === null ? { allow: true } : { allow: false, reason: reasons[at] });

// A long command is written as pieces, each a text or [text, times].
const unpack = (packed) =>
  typeof packed === 'string'
    ? packed
    : packed.map((part) => (typeof part === 'string' ? part : part[0].repeat(part[1]))).join('');

test('every command of the table gets its verdict on each of the five tools', (t) => {
  const root = approvedProject(t);
  for (const [packed, claude, other] of rows) {
    const command = unpack(packed);
    assert.deepEqual(judge({ root, command }), expected(claude), command);
    for (const host of OTHERS)
      assert.deepEqual(judge({ root, host, command }), expected(other), `${host}: ${command}`);
  }
});
