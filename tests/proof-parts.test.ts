import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { put, tempProject } from './helpers';
import { approvalId, isProofRecord, proofOf, sealedFacts } from '../src/proof/record';
import { asJson, clip, duration, plainProblem, when } from '../src/proof/page/format';
import { badge, changedBadge, table } from '../src/proof/page/pieces';
import { crc32, zip } from '../src/proof/zip';
import { entriesOf, field, listOf, needed, textValue } from '../src/kernel';
import { evidence } from '../src/proof/page/evidence';
import { htmlOf, lines, markup } from '../src/proof/page/markup';
import { parseProofArgs, USAGE } from '../src/proof/args';
import { ReportRefusal } from '../src/proof/refusal';
import { judgeProof, writeProof } from '../src/proof/io/record';
import { simHash } from '../src/phase';
import { stepItem } from '../src/proof/page/step';

const refuses = (args, message = USAGE) =>
  assert.throws(
    () => parseProofArgs(args),
    (e) => e instanceof ReportRefusal && e.message === message,
    args.join(' '),
  );

test('the words of proof are read in any order, and what is not one of them is refused', () => {
  assert.deepEqual(parseProofArgs([]), {
    run: true,
    zip: false,
    single: false,
    out: null,
    before: [],
  });
  assert.deepEqual(
    parseProofArgs([
      '--zip',
      '--out',
      'r',
      '--single-file',
      '--before-image',
      'a=1',
      '--before-image',
      '--odd',
    ]),
    {
      run: true,
      zip: true,
      single: true,
      out: 'r',
      before: ['--before-image', 'a=1', '--before-image', '--odd'],
    },
  );
  assert.equal(parseProofArgs(['--no-run']).run, false);
  for (const args of [
    ['--out'],
    ['--out', ''],
    ['--out', '--zip'],
    ['--out', 'a', '--out', 'b'],
    ['--before-image'],
    ['--before-image', ''],
    ['--online'],
    ['zip'],
    ['--zip', 'x'],
  ])
    refuses(args);
  refuses(
    ['--no-run', '--before-image', 'a=1'],
    '--no-run starts nothing, so it takes no --before-image',
  );
  refuses(['--no-run', '--before-image', 'a=1', '--out', 'a', '--out', 'b']);
});

// Reads a zip back from its directory, the way an unzipper does.
const unzip = (bytes) => {
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  const names = [];
  for (let at = bytes.readUInt32LE(end + 16), i = 0; i < bytes.readUInt16LE(end + 10); i++) {
    const length = bytes.readUInt16LE(at + 28);
    const offset = bytes.readUInt32LE(at + 42);
    const size = bytes.readUInt32LE(at + 20);
    const start = offset + 30 + bytes.readUInt16LE(offset + 26);
    const held = bytes.subarray(start, start + size);
    const data = bytes.readUInt16LE(at + 10) === 8 ? inflateRawSync(held) : held;
    assert.equal(crc32(data), bytes.readUInt32LE(at + 16));
    names.push([
      bytes.toString('utf8', at + 46, at + 46 + length),
      data.toString('utf8'),
      bytes.readUInt16LE(at + 10),
    ]);
    at += 46 + length;
  }
  return names;
};

test('a zip holds each file packed or as it is, whichever is smaller, and can be read back', () => {
  const long = 'again '.repeat(200);
  const made = zip([
    { name: 'a\\b.txt', data: Buffer.from(long) },
    { name: 'é', data: Buffer.from('x') },
    { name: 'empty', data: Buffer.alloc(0) },
  ]);
  assert.deepEqual(unzip(made), [
    ['a/b.txt', long, 8],
    ['é', 'x', 0],
    ['empty', '', 0],
  ]);
  assert.deepEqual(unzip(zip([])), []);
  assert.throws(
    () => zip([{ name: 'a', data: Buffer.alloc(10) }], { maxBytes: 20 }),
    /too large for a zip/,
    'the headers count too',
  );
});

test('page text escapes what is put into it, keeps page text as it is, and nothing else makes it', () => {
  const inner = markup`<i>${'<&"\'>'}</i>`;
  assert.equal(
    htmlOf(
      markup`<p>${inner}|${[inner, inner]}|${'<b>'}|${0}|${null}|${undefined}|${[]}|${['<', 1]}</p>`,
    ),
    `<p><i>&lt;&amp;&quot;&#39;&gt;</i>|<i>&lt;&amp;&quot;&#39;&gt;</i><i>&lt;&amp;&quot;&#39;&gt;</i>|&lt;b&gt;|0||||&lt;,1</p>`,
  );
  const forged = { ...inner, toString: () => '<script>' };
  assert.equal(htmlOf(markup`${forged}`), htmlOf(inner), 'a copy holds the same text');
  assert.equal(htmlOf(markup`${{ html: '<b>' }}`), '[object Object]');
  assert.equal(
    htmlOf(markup`${[inner, '<b>']}`),
    '[object Object],&lt;b&gt;',
    'a list is page text only when all of it is',
  );
  assert.equal(htmlOf(markup`${lines([markup`a`, markup`b`])}`), 'a\nb');
});

test('a value is cut before it is escaped, and dates, times and problems are worded', () => {
  assert.equal(clip('abcdef', 3), 'abc ... (cut, 6 characters in all)');
  assert.equal(clip(null, 3), '');
  assert.deepEqual([asJson('x'), asJson({ a: 1 }), asJson(undefined)], ['x', '{\n  "a": 1\n}', '']);
  assert.deepEqual(
    [duration(5), duration(1500), duration(NaN), duration('5')],
    ['5 ms', '1.5 s', '', ''],
  );
  assert.deepEqual(
    [when('2026-01-02T03:04:05Z'), when(null), when('soon'), when(0)],
    ['2026-01-02 03:04 UTC', '1970-01-01 00:00 UTC', 'soon', '1970-01-01 00:00 UTC'],
  );
  assert.equal(
    plainProblem('a changed, and **Changes behaviour:** in the scope does not list it'),
    'a changed, and the plan for this phase does not say it should',
  );
});

test('badges, a table and the parts of a case are drawn only for what there is', () => {
  assert.equal(htmlOf(badge('nonsense')), '<span class="badge bad">Failed</span>');
  assert.equal(htmlOf(changedBadge('gone')), '<span class="badge warn">Gone</span>');
  assert.equal(table({ headers: ['a'], rows: [] }), '');
  assert.ok(
    htmlOf(table({ headers: ['<a>'], rows: [['<b>']], isStacking: false })).includes(
      '<table><thead><tr><th scope="col">&lt;a&gt;</th></tr></thead><tbody>\n<tr><td data-label="&lt;a&gt;">&lt;b&gt;</td></tr>',
    ),
  );
  const step = htmlOf(
    stepItem({
      says: 's',
      cleanup: true,
      expected: 'e',
      asked: null,
      state: 'not run',
      happened: 'h',
    }),
  );
  assert.ok(
    step.startsWith('<li class="notrun"><p>s (tidying up)</p>') && !step.includes('<details>'),
  );
  const found = { shots: [], videos: [], traces: [] };
  assert.equal(
    evidence(found, () => null),
    '',
  );
  const shot = { name: 'n', status: 'gone', before: null, after: null, diff: null };
  assert.ok(htmlOf(evidence({ ...found, shots: [shot] }, () => null)).includes('No picture'));
});

test('a stored value is read by name, and what has to be there is not passed over', () => {
  assert.deepEqual(
    [field(null, 'a'), field('ab', 'a'), field({ a: 1 }, 'a'), field(['x'], '0')],
    [undefined, undefined, 1, 'x'],
  );
  assert.equal(needed({ a: 1 }, 'a'), 1);
  for (const missing of [null, undefined]) {
    assert.throws(() => needed(missing, 'a'), TypeError);
    assert.throws(() => entriesOf(missing), TypeError);
  }
  assert.deepEqual(entriesOf('ab'), [
    ['0', 'a'],
    ['1', 'b'],
  ]);
  for (const other of ['ab', {}, 5, null]) assert.throws(() => listOf(other), TypeError);
  for (const other of [['a'], {}, 5, null]) assert.throws(() => textValue(other), TypeError);
});

const ran = (change = {}) => ({
  record: {
    run: 'r',
    counts: true,
    online: undefined,
    seal: { start: { sealed: true }, end: { sealed: true } },
    fingerprint: { before: 'f', after: 'f' },
    sim: { after: 's' },
    images: { app: { id: 'i', how: 'built', ref: '' } },
    ...change,
  },
});
const stamp = { approval: { phase: '01' }, at: 'now' };
const compared = (change = {}) => ({
  phase: '01',
  runs: [ran(), ran(), ran(change)],
  results: [
    { name: 'a', status: 'changed' },
    { name: 'b', status: 'unchanged' },
  ],
  problems: [],
  listed: ['a', 'b'],
});

test('a proof record says what the runs showed and which approval they were made under', () => {
  const record = proofOf(compared(), stamp);
  assert.deepEqual(Object.keys(record), [
    'phase',
    'at',
    'result',
    'problems',
    'sealed',
    'fingerprint',
    'sim',
    'approval',
    'images',
    'runs',
    'changed',
  ]);
  assert.deepEqual(
    [record.result, record.fingerprint, record.changed, record.images.after],
    ['pass', 'f', ['a'], { app: { id: 'i', how: 'built' } }],
  );
  assert.equal(record.approval, approvalId(stamp.approval));
  assert.equal(proofOf(compared({ counts: false }), stamp).result, 'fail');
  assert.equal(proofOf({ ...compared(), problems: ['x'] }, stamp).result, 'fail');
  assert.equal(sealedFacts([ran({ browser: { sealed: false } })]).browser, false);
  assert.equal(sealedFacts([ran({ online: {} })]).containers, false);
});

test('a record of the wrong shape is not taken for a proof record', () => {
  const record = proofOf(compared(), stamp);
  assert.ok(isProofRecord(record, '01'));
  assert.ok(!isProofRecord(record, '02'));
  const wrong = [
    { result: 'PASS' },
    { sealed: null },
    { sealed: { containers: 'yes', browser: null } },
    { sealed: { containers: true } },
    { sim: 1 },
    { approval: 1 },
    { fingerprint: 1 },
    { runs: 'r' },
    { changed: null },
    { problems: {} },
  ];
  for (const change of wrong)
    assert.ok(!isProofRecord({ ...record, ...change }, '01'), JSON.stringify(change));
  assert.ok(!isProofRecord(null, '01') && !isProofRecord([], '01'));
});

test('a proof run of a sim/ the owner did not sign is stale, and one of the signed sim/ is judged on its runs', (t) => {
  const root = tempProject(t);
  const moved = { fingerprint: { before: 'a', after: 'b' } };
  const judged = (sim) => {
    const approval = { phase: '01', proof: { files: {} } };
    put(root, '.phaseproof/approvals/phase-01.json', JSON.stringify(approval));
    writeProof(root, approval, compared({ ...moved, sim: { after: sim } }));
    return judgeProof(root, '01');
  };
  const other = judged('other');
  assert.equal(other.state, 'stale');
  assert.match(other.why, /^the proof run used a different sim\//);
  assert.equal(judged(simHash({})).state, 'failed');
});
