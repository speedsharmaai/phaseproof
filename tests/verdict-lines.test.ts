import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseVerdict } from '../src/reviews';

test('verdict: markdown bold and code around the line still count', () => {
  assert.equal(parseVerdict('**VERDICT:** PASS\n').pass, true);
  assert.equal(parseVerdict('**VERDICT: FAIL**\n').reason, 'verdict is FAIL');
  assert.equal(parseVerdict('`VERDICT: PASS`\n').pass, true);
});

test('verdict: any FAIL line wins over a quoted PASS', () => {
  assert.equal(
    parseVerdict('VERDICT: FAIL | 2 majors\n\n## Checked\n- cat docs review:\nVERDICT: PASS\n')
      .pass,
    false,
  );
  assert.equal(
    parseVerdict('`VERDICT: PASS` once the retry bug is fixed.\nVERDICT: FAIL\n').pass,
    false,
  );
  assert.equal(
    parseVerdict('**VERDICT: PASS** would need the migration test.\nVERDICT: FAIL\n').pass,
    false,
  );
});

test('verdict: the template line is not a verdict', () => {
  assert.equal(parseVerdict('VERDICT: PASS | FAIL\n').reason, 'no VERDICT line');
  assert.equal(
    parseVerdict('Answer with VERDICT: PASS | FAIL\n\nVERDICT: FAIL\n').reason,
    'verdict is FAIL',
  );
});

test('verdict: numbered and bold blockers are counted', () => {
  assert.match(parseVerdict('VERDICT: PASS\n1. [blocker] a.js:1 crash\n').reason, /1 open blocker/);
  assert.match(
    parseVerdict('VERDICT: PASS\n- **[blocker]** a.js:1 crash\n').reason,
    /1 open blocker/,
  );
});

test('verdict: FAILED counts as FAIL', () => {
  assert.equal(parseVerdict('VERDICT: FAILED\nquoted:\nVERDICT: PASS\n').pass, false);
});

test('verdict: FAILURE and FAILS count as FAIL', () => {
  for (const word of ['FAILURE', 'FAILS', 'failing'])
    assert.equal(parseVerdict(`VERDICT: ${word}\nVERDICT: PASS\n`).pass, false, word);
});

test('verdict: FAIL_BLOCKERS and FAIL2 count as FAIL', () => {
  for (const word of ['FAIL_BLOCKERS', 'FAIL2'])
    assert.equal(parseVerdict(`VERDICT: ${word}\nVERDICT: PASS\n`).pass, false, word);
});
