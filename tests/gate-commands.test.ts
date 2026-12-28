// Every command the tests and the golden recordings ran through the gate, with the verdict 1.0.3
// gave it. A change here is a change in what phaseproof refuses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { judge } from '../src/hosts/io';
import { textValue } from '../src/kernel';
import { either, isNull, isNumber, isText, listOfKind, shape, type Guarded } from './guards';
import { approvedProject, isList, parsed } from './helpers';

// A long command is written as pieces, each a text or [text, times].
const isRepeat = (value: unknown): value is [string, number] =>
  isList(value) && value.length === 2 && isText(value[0]) && isNumber(value[1]);
const isPacked = either(isText, listOfKind(either(isText, isRepeat)));
const isAt = either(isNumber, isNull);
const isRow = (value: unknown): value is [Guarded<typeof isPacked>, number | null, number | null] =>
  isList(value) && value.length === 3 && isPacked(value[0]) && isAt(value[1]) && isAt(value[2]);

const { reasons, rows } = parsed(
  readFileSync(new URL('fixtures/gate/commands.json', import.meta.url), 'utf8'),
  shape({ reasons: listOfKind(isText), rows: listOfKind(isRow) }),
);
const OTHERS = ['codex', 'copilot', 'gemini', 'antigravity'];
const expected = (at: number | null) =>
  at === null ? { allow: true } : { allow: false, reason: textValue(reasons[at]) };

const unpack = (packed: Guarded<typeof isPacked>): string =>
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
