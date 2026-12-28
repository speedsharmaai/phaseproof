import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectSecrets, envFiles } from '../src/sim/io';
import { makeRedactor, ordinary, setField, textValue, variants, isRecord } from '../src/kernel';
import { parseEnv } from '../src/sim';
import { render } from '../src/proof/page/render';
import { esc } from './proof-calls';
import { expected, failureRows, happened } from '../src/proof';
import { checkOut, writeReport, writeSingle } from './proof-calls';
import { crc32, zip } from '../src/proof/zip';
import { parseProofArgs } from '../src/proof/args';
import { proofFile } from '../src/proof/io/record';
import { put, readAll, tempProject, range, parsed } from './helpers';
import { PROOF, ask, assets, folder, page, proof, proofRig } from './proof-rig';
import type { Model, Step } from '../src/proof/model';
import { must, dig } from './guards';
import { reportCase, reportStep } from './records';

const count = (text: string, part: string) => text.split(part).length - 1;
const fixture = fileURLToPath(new URL('./fixtures/env.fixture', import.meta.url));
const SECRET = 'zq7Hk2+pLm/9xWv';

test('a recorded run of 9 cases: 9 case blocks with their titles, text shown as text, nothing loaded from the internet', async (t) => {
  const scenarios = Object.fromEntries(
    Array.from({ length: 8 }, (_, i) => [`case-${i}`, ask(`/c${i}`, `Case number ${i} answers.`)]),
  );
  setField(scenarios, 'case-0', ask('/c0', 'Type <script>alert("x")</script> in the box.'));
  const rig = await proofRig(t, {
    scenarios,
    browser: true,
    scope: `${PROOF}\n\n**Changes behaviour:** shots`,
    door: () => ({ body: { site: 'http://example.com/a.js' } }),
  });
  const r = await proof(rig);
  assert.equal(r.code, 0, r.err + r.out);
  const html = page(rig.root);
  assert.equal(count(html, '<section class="case"'), 9);
  for (const i of range(8, 1))
    assert.ok(html.includes(`<h3>Case number ${i} answers.</h3>`), `title ${i}`);
  assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'));
  assert.equal(count(html, '<script>'), 1, "only the page's own script");
  assert.ok(!html.includes('<script>alert'));
  assert.equal((html.match(/(?:src|href)="http/g) ?? []).length, 0);
  assert.ok(html.includes('<strong>PASSED</strong>') && !html.includes('NOT SEALED'));
  assert.ok(
    html.includes('composer: changed</h5>') &&
      html.includes('<figcaption>Before</figcaption>') &&
      html.includes('<figcaption>Where they differ</figcaption>'),
  );
  assert.equal(count(html, '<video '), 1, 'the video of the new code only');
  for (const [, src] of html.matchAll(/src="([^"]+)"/g))
    assert.ok(existsSync(join(folder(rig.root), textValue(src))), src);
  assert.match(r.out, /verdict: PASSED\. 9 of 9 cases passed\./);
  assert.ok(r.out.includes(`report: ${join(folder(rig.root), 'index.html')}`));

  const [, policy] = must(/Content-Security-Policy" content="([^"]+)"/.exec(html));
  const csp = textValue(policy);
  const hashOf = (tag: string) =>
    `sha256-${createHash('sha256')
      .update(html.slice(html.indexOf(`<${tag}>`) + tag.length + 2, html.indexOf(`</${tag}>`)))
      .digest('base64')}`;
  assert.ok(
    csp.includes(`style-src &#39;${hashOf('style')}&#39;`) ||
      csp.includes(`style-src '${hashOf('style')}'`),
    csp,
  );
  assert.ok(csp.includes(`script-src '${hashOf('script')}'`), csp);
  assert.ok(
    csp.startsWith("default-src 'none'") && !csp.includes('unsafe') && !csp.includes('http'),
    csp,
  );
});

test('a planted secret in a response body, a log line and a request header is in no file of the report, zip included, and the footer says 3', async (t) => {
  const rig = await proofRig(t, {
    scenarios: {
      health: ask('/health', 'The service answers.', {
        headers: { authorization: `Bearer ${SECRET}` },
      }),
    },
    files: {
      'print.mjs':
        "import { readFileSync } from 'node:fs';\nconsole.log('connecting with ' + readFileSync('.env', 'utf8').split('PARTNER_CODE=')[1].split('\\n')[0]);\n",
      '.gitignore': '.env\n',
    },
    door: () => ({ body: { note: SECRET } }),
    approve: false,
  });
  copyFileSync(fixture, join(rig.root, '.env'));
  const config = join(rig.root, '.phaseproof/config.json');
  writeFileSync(
    config,
    JSON.stringify({
      ...parsed(readFileSync(config, 'utf8'), isRecord),
      checks: ['node print.mjs'],
    }),
  );
  assert.equal(rig.bench.cli(rig.root, 'approve', '01').code, 0);
  assert.equal(rig.bench.cli(rig.root, 'check').code, 0);
  const r = await proof(rig, '--zip');
  assert.equal(r.code, 0, r.err + r.out);
  assert.ok(!r.out.includes(SECRET));
  const html = page(rig.root);
  assert.ok(html.includes('connecting with &lt;redacted&gt;'), 'the log line');
  assert.ok(html.includes('&quot;note&quot;: &quot;&lt;redacted&gt;&quot;'), 'the response body');
  assert.ok(html.includes('&quot;authorization&quot;: &quot;&lt;redacted&gt;&quot;'), 'the header');
  assert.ok(html.includes('3 replacements made'), /\d+ replacements? made/.exec(html)?.[0]);
  const limit =
    'One that nothing names, or that is named in an unusual way, can be missed, unless it is 8 characters or more and mixes letters and digits. Read the report before you send it.';
  assert.ok(
    html.includes(limit) && r.out.includes(limit),
    'the limit is said on the page and in the output',
  );
  for (const form of variants(SECRET))
    assert.equal(count(readAll(join(rig.root, '.phaseproof/proof')), form), 0, form);
  const zipped = unzipped(t, join(rig.root, '.phaseproof/proof/proof-phase-01.zip'));
  if (zipped) assert.equal(count(readAll(zipped), SECRET), 0);
});

function unzipped(t: TestContext, file: string) {
  if (spawnSync('unzip', ['-v']).status !== 0) {
    t.diagnostic('unzip is not installed here, so the zip was not opened');
    return null;
  }
  assert.equal(spawnSync('unzip', ['-tq', file]).status, 0, 'unzip -t');
  const dir = tempProject(t);
  assert.equal(spawnSync('unzip', ['-q', file, '-d', dir]).status, 0);
  return dir;
}

test('evidence that no longer matches its hash is not shown, and the case says so; --no-run starts nothing and leaves the proof record alone', async (t) => {
  const rig = await proofRig(t, {
    browser: true,
    scope: `${PROOF}\n\n**Changes behaviour:** shots`,
  });
  assert.equal((await proof(rig)).code, 0);
  const record = readFileSync(proofFile(rig.root, '01'), 'utf8');
  const compared = parsed(
    readFileSync(join(rig.root, '.phaseproof/runs/phase-01-compare.json'), 'utf8'),
    isRecord,
  );
  const cache = join(rig.root, '.phaseproof/cache/sim', textValue(dig(compared, 'runs', '2')));
  const before = assets(rig.root);
  appendFileSync(join(cache, 'evidence', 'shots.step-1.screenshot.heading.png'), 'x');
  appendFileSync(join(cache, 'health', 'step-1.json'), ' ');
  const calls = rig.calls.length;
  const r = await proof(rig, '--no-run');
  assert.equal(r.code, 0, r.err);
  assert.equal(rig.calls.length, calls, 'no docker call');
  assert.equal(readFileSync(proofFile(rig.root, '01'), 'utf8'), record);
  const html = page(rig.root);
  assert.equal(assets(rig.root).length, before.length - 1);
  assert.match(html, /This file no longer matches what the run recorded, so it is not shown/);
  assert.match(
    html,
    /What this step saw is no longer on disk as the run recorded it, so it is not shown/,
  );

  rmSync(join(rig.root, '.phaseproof/runs/sim', `${textValue(dig(compared, 'runs', '0'))}.json`));
  const gone = await proof(rig, '--no-run');
  assert.match(gone.err, /the record of run phase-01-before-[0-9a-f]+ is missing or damaged/);
});

test('--no-run after the code and sim/ moved on says so, and with nothing recorded it refuses', async (t) => {
  const rig = await proofRig(t);
  assert.match((await proof(rig, '--no-run')).err, /no run is recorded for phase 01 yet/);
  assert.equal((await proof(rig)).code, 0);
  put(rig.root, 'src/a.js', 'two\n');
  put(rig.root, 'sim/scenarios/health.json', JSON.stringify(ask('/other', 'Another title.')));
  assert.equal((await proof(rig, '--no-run')).code, 0);
  const html = page(rig.root);
  assert.match(html, /The code has changed since this run/);
  assert.match(html, /The files under sim\/ have changed since this run/);
  assert.ok(html.includes('<h3>The service answers.</h3>'), 'the scenario is shown as it ran');
});

test('a run that fails is reported as FAILED with its reason, the command exits 1, and an unapproved phase is refused', async (t) => {
  const rig = await proofRig(t, {
    door: (_req, state) => ({ status: state.created === 3 ? 500 : 200, body: {} }),
  });
  const r = await proof(rig);
  assert.equal(r.code, 1);
  assert.match(
    r.out,
    /verdict: FAILED\. 0 of 1 cases passed\.\n {2}health: A step failed on the new code\./,
  );
  const html = page(rig.root);
  assert.ok(html.includes('<strong>FAILED</strong>') && html.includes('class="verdict fail"'));
  assert.ok(html.includes('It failed: expected status 200, got 500'));
  assert.equal(parsed(readFileSync(proofFile(rig.root, '01'), 'utf8'), isRecord)['result'], 'fail');

  const bare = await proofRig(t, { approve: false });
  assert.match((await proof(bare)).err, /phase 01 is not approved/);
});

test('--zip opens with a standard unzip and the same folder gives the same bytes; names use "/" and the limits are refused', async (t) => {
  const rig = await proofRig(t, {
    browser: true,
    scope: `${PROOF}\n\n**Changes behaviour:** shots`,
  });
  assert.equal((await proof(rig, '--zip')).code, 0);
  const file = join(rig.root, '.phaseproof/proof/proof-phase-01.zip');
  const first = readFileSync(file);
  assert.equal((await proof(rig, '--no-run', '--zip')).code, 0);
  assert.deepEqual(readFileSync(file), first);
  const dir = unzipped(t, file);
  if (dir) {
    assert.deepEqual(
      readFileSync(join(dir, 'proof-phase-01/index.html')),
      readFileSync(join(folder(rig.root), 'index.html')),
    );
    for (const a of assets(rig.root))
      assert.deepEqual(
        readFileSync(join(dir, 'proof-phase-01/assets', a)),
        readFileSync(join(folder(rig.root), 'assets', a)),
      );
    assert.deepEqual(readdirSync(join(dir, 'proof-phase-01/assets')).sort(), assets(rig.root));
  }
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
  assert.equal(zip([{ name: 'a\\b.txt', data: Buffer.from('x') }]).includes('a/b.txt'), true);
  assert.throws(
    () => zip([{ name: 'a', data: Buffer.alloc(11) }], { maxBytes: 10 }),
    /too large for a zip/,
  );
  assert.throws(
    () =>
      zip(
        [
          { name: 'a', data: Buffer.alloc(1) },
          { name: 'b', data: Buffer.alloc(1) },
        ],
        { maxEntries: 1 },
      ),
    /too large for a zip/,
  );
  assert.equal((await proof(rig, '--no-run')).code, 0);
  assert.ok(!existsSync(file), 'a zip of an earlier page does not stay beside a new one');
});

test('--single-file holds the pictures and video inside the page, and refuses over the limit', async (t) => {
  const rig = await proofRig(t, {
    browser: true,
    scope: `${PROOF}\n\n**Changes behaviour:** shots`,
  });
  assert.equal((await proof(rig, '--single-file')).code, 0);
  const one = readFileSync(join(rig.root, '.phaseproof/proof/proof-phase-01.html'), 'utf8');
  assert.ok(
    one.includes('src="data:image/png;base64,') && one.includes('src="data:video/webm;base64,'),
  );
  assert.ok(!one.includes('src="assets/'));
  const compared = parsed(
    readFileSync(join(rig.root, '.phaseproof/runs/phase-01-compare.json'), 'utf8'),
    isRecord,
  );
  const report = writeReport(rig.root, '01', compared);
  assert.throws(
    () => writeSingle(rig.root, '01', report, { limit: 100 }),
    /over the 0 MB a single file holds\. Use --zip instead/,
  );
});

test('--out writes only into a folder of its own, outside the project or ignored by git, and never over files it did not write', async (t) => {
  const rig = await proofRig(t, { files: { '.gitignore': 'shared/\n' } });
  const away = tempProject(t);
  const target = join(away, 'r');
  assert.equal((await proof(rig, '--out', target)).code, 0);
  assert.equal(readFileSync(join(target, 'index.html'), 'utf8'), page(rig.root));
  writeFileSync(join(target, 'notes.txt'), "the owner's");
  assert.equal(
    (await proof(rig, '--no-run', '--out', target)).code,
    0,
    'an earlier report of ours is written over',
  );
  assert.equal(readFileSync(join(target, 'notes.txt'), 'utf8'), "the owner's");
  assert.equal(
    (await proof(rig, '--no-run', '--out', join(rig.root, 'shared/report'))).code,
    0,
    'inside the project where git ignores it',
  );

  const no = (wanted: string, why: RegExp) =>
    assert.throws(() => checkOut(rig.root, wanted, ['index.html']), why, wanted);
  no(join(rig.root, 'report'), /git does not ignore it, so the report would count as changed code/);
  no(rig.root, /holds the project/);
  no(join(rig.root, '..'), /holds the project/);
  no(join(rig.root, '.phaseproof/x'), /phaseproof's own/);
  no(put(away, 'file.txt'), /a file, not a folder/);
  const foreign = tempProject(t);
  put(foreign, 'index.html', 'someone else');
  no(foreign, /holds files phaseproof did not write/);
  put(foreign, '.phaseproof-report.json', JSON.stringify({ files: [] }));
  no(foreign, /index\.html there is not from an earlier report/);
  put(foreign, '.phaseproof-report.json', JSON.stringify({ files: ['../x'] }));
  no(foreign, /holds files phaseproof did not write/);
  assert.equal((await proof(rig, '--out', foreign)).code, 1);
  assert.equal(readFileSync(join(foreign, 'index.html'), 'utf8'), 'someone else');
  const calls = rig.calls.length;
  await proof(rig, '--out', join(rig.root, 'report'));
  assert.equal(rig.calls.length, calls, 'refused before anything runs');
  if (process.platform !== 'win32') {
    symlinkSync(rig.root, join(away, 'link'), 'dir');
    no(join(away, 'link', 'report'), /git does not ignore it/);
    no(join(away, 'link'), /holds the project/);
  }
});

test('the command line: unknown options and --no-run with --before-image are refused', () => {
  assert.deepEqual(parseProofArgs(['--zip', '--out', 'x', '--before-image', 'app=a:b']), {
    run: true,
    zip: true,
    single: false,
    out: 'x',
    before: ['--before-image', 'app=a:b'],
  });
  for (const bad of [
    ['name'],
    ['--out'],
    ['--out', '--zip'],
    ['--out', 'a', '--out', 'b'],
    ['--before-image'],
    ['--online'],
  ])
    assert.throws(() => parseProofArgs(bad), /usage: phaseproof proof/, bad.join(' '));
  assert.throws(
    () => parseProofArgs(['--no-run', '--before-image', 'a=b']),
    /takes no --before-image/,
  );
});

test('env files are found and read the way compose reads them', (t) => {
  const root = tempProject(t);
  const files = ['env.fixture.md', 'api/x.env', '.envrc', 'node_modules/p/.env'];
  for (const f of files) put(root, f, 'A=1');
  assert.deepEqual(envFiles(root).files, ['.envrc', 'api/x.env']);
  const read = parseEnv(
    '# c\nexport A = one two # note\nB="multi\nline"\nC=\'q#x\'\r\nD=\nE="a\\nb"\nbad line\n',
  );
  for (const [name, value] of [
    ['A', 'one two'],
    ['B', 'multi\nline'],
    ['C', 'q#x'],
    ['D', ''],
    ['E', 'a\nb'],
  ])
    assert.ok(
      read.some((r) => r[0] === name && r[1] === value),
      `${name}=${value}`,
    );
});

test('what is collected: env values of 6 or more, URL passwords, secret headers and the redact list; an ordinary setting under an ordinary name is left alone', (t) => {
  const root = tempProject(t);
  copyFileSync(fixture, join(root, '.env'));
  const scenarios = [
    {
      steps: [
        {
          headers: {
            cookie: 'sid=abc123def; theme=darkmode',
            'x-api-key': 'key-000111',
            accept: 'application/json',
          },
        },
      ],
    },
  ];
  const { secrets } = collectSecrets(root, {
    manifest: { services: { payments: {} }, redact: ['Project Nightjar', 'abc'] },
    scenarios,
  });
  for (const s of [
    SECRET,
    's3cretpw-db',
    'abc123def',
    'key-000111',
    'Project Nightjar',
    'darkmode',
  ])
    assert.ok(secrets.includes(s), s);
  for (const s of ['production', 'http://payments:4010', 'application/json', 'abc', '3000'])
    assert.ok(!secrets.includes(s), s);
  assert.equal(ordinary('NODE_ENV', 'production'), true);
  assert.equal(ordinary('PEER', 'payments', ['payments']), true);
  assert.equal(ordinary('API_KEY', 'production'), false, 'a secret name is never exempt');
  assert.equal(ordinary('DB_PASSWORD', 'localhost'), false);
  assert.equal(ordinary('NODE_ENV', 'productiom'), false);
  assert.equal(ordinary('SITE', 'http://user:pw@localhost'), false);
  assert.equal(ordinary('SITE', 'http://localhost/hooks/T0K3N'), false);
  assert.equal(ordinary('SITE', 'https://hooks.example.com'), false);
});

test('a value written again as JSON, in a URL, in HTML or in base64 at any offset is hidden', () => {
  const secret = 'p"w/ \\<é>&+=12';
  const forms = [
    secret,
    JSON.stringify({ a: secret }),
    JSON.stringify(JSON.stringify([secret])),
    encodeURIComponent(secret),
    new URLSearchParams({ q: secret }).toString(),
    esc(secret),
  ];
  for (const prefix of ['', 'u', 'us', 'user:'])
    forms.push(
      Buffer.from(`${prefix}${secret}`).toString('base64'),
      Buffer.from(`${prefix}${secret}tail`).toString('base64url'),
    );
  for (const form of forms) {
    const r = makeRedactor([secret]);
    const out = r.text(`x ${form} y`);
    assert.ok(out.includes('<redacted>') && r.count >= 1, form);
    for (const v of variants(secret)) assert.ok(!out.includes(v), `${form}: ${v}`);
  }
});

test('overlapping values leave no piece, a value cut off at the end is hidden, header lines are hidden, short values are not used', () => {
  const r = makeRedactor(['abcdefgh', 'efghijkl', 'short', 'a-long-secret-value']);
  assert.equal(r.text('<abcdefghijkl> short'), '<<redacted>> short');
  assert.equal(r.count, 1);
  assert.equal(r.text('it began a-long-sec'), 'it began <redacted>');
  assert.equal(r.text('a-long but no more'), 'a-long but no more');
  assert.equal(
    r.text('Authorization: Bearer q1w2e3r4t5\ncookie=sid=778899aa; b=2\n"x-api-key": "zzz111222"'),
    'Authorization: Bearer <redacted>\ncookie=<redacted>\n"x-api-key": "<redacted>"',
  );
  assert.equal(
    r.text('Authorization: <redacted> and authorization: Bearer <redacted>'),
    'Authorization: <redacted> and authorization: Bearer <redacted>',
  );
  assert.deepEqual(
    makeRedactor(['123456789']).deep({ '123456789': [123456789, 1234, true, null] }),
    { '<redacted>': ['<redacted>', 1234, true, null] },
  );
});

test('1 MB of hostile text is redacted in under 5 seconds', () => {
  const secrets = Array.from({ length: 500 }, (_, i) => `aaaaaa${'a'.repeat(i % 40)}${i}`);
  const r = makeRedactor(secrets);
  const t0 = Date.now();
  r.text(
    `${'a'.repeat(5e5)}${'authorization: '.repeat(2e4)}${'cookie'.repeat(3e4)}${textValue(secrets[3]).repeat(10)}`,
  );
  assert.ok(Date.now() - t0 < 5000, `${Date.now() - t0} ms`);
});

const HOSTILE = '"><img src=x onerror=alert(1)></pre></script><script>alert(2)</script>\'';
function hostileModel(text: string): Model {
  const step: Step = {
    cleanup: false,
    says: text,
    expected: text,
    happened: text,
    state: 'failed',
    asked: { [text]: text },
    saw: text,
  };
  return {
    phase: '01',
    name: text,
    goal: text,
    verdict: 'FAILED',
    sealed: false,
    unsealed: [text],
    commit: text,
    date: text,
    problems: [text],
    notes: [text],
    cases: [
      {
        name: text,
        title: text,
        why: text,
        manual: [text],
        status: 'failed',
        reason: text,
        beforeFailure: text,
        ms: 5,
        steps: [step],
        compare: { rows: [{ name: text, status: 'changed', before: text, after: { a: text } }] },
        shots: [{ name: text, status: 'changed', before: 0, after: 1, diff: null }],
        videos: [
          { name: text, asset: 0 },
          { name: text, asset: null, note: text },
        ],
        traces: [text],
        notes: [text],
      },
    ],
    failures: [{ title: text, broken: text, expected: text, happened: text }],
    checks: { note: text, results: [{ cmd: text, ok: false, ms: 1, tail: text }] },
    environment: {
      stack: [{ kind: text, name: text, folder: text }],
      images: [
        {
          service: text,
          image: text,
          id: text,
          how: text,
          before: { id: text, how: text, ref: text },
        },
      ],
      browser: { image: text, id: text, how: text },
      mocks: [{ api: text, service: text }],
    },
  };
}
const draw = (model: Model) =>
  render(model, {
    css: 'a{}',
    js: 'x()',
    src: (n: number) => (n === 0 ? HOSTILE : null),
    reportId: HOSTILE,
    replaced: 1,
  });

test('every value of the page is escaped, in text and in attributes', () => {
  const html = draw(hostileModel(HOSTILE));
  assert.equal(count(html, '<img src=x'), 0);
  assert.equal(count(html, '<script>'), 1);
  assert.equal(count(html, '</script>'), 1);
  for (const [, value] of html.matchAll(
    / (?:src|alt|data-title|data-report|aria-label|data-label)="([^"]*)"/g,
  ))
    assert.ok(!/[<>']/.test(textValue(value)), value);
  assert.ok(
    html.includes('NOT SEALED') &&
      html.includes('<strong>FAILED</strong>') &&
      html.includes('<title>FAILED, NOT SEALED'),
  );
  assert.equal(esc(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
});

test('1 MB values are cut and the page is drawn in under 5 seconds', () => {
  const t0 = Date.now();
  const html = draw(hostileModel('<"'.repeat(5e5)));
  assert.ok(Date.now() - t0 < 5000, `${Date.now() - t0} ms`);
  assert.ok(
    html.length < 1e6 && html.includes('(cut, 1000000 characters in all)'),
    String(html.length),
  );
});

test('expected and happened are plain sentences for every kind of step', () => {
  const table: [Readonly<Record<string, unknown>>, object, string, string][] = [
    [
      {
        kind: 'request',
        expect: {
          status: [200, 201],
          json: { id: '{{a.id}}' },
          headers: { 'content-type': 'json' },
        },
      },
      { status: 200, json: { id: 'x' } },
      'An answer with status 200 or 201, id is "(the a.id kept earlier)", content-type header holds "json".',
      'The answer had status 200, id is "x".',
    ],
    [
      { kind: 'run', expect: { output: { contains: 'ok' } } },
      { exit: 0 },
      'The command ends with code 0 and prints "ok".',
      'It ended with code 0.',
    ],
    [{ kind: 'send', topic: 't' }, {}, 'The message is put on t.', 'Sent.'],
    [
      { kind: 'receive', topic: 't', within: 1, match: { a: 2 } },
      { count: 1 },
      'A message on t where a is 2, within 1 second.',
      '1 matching message arrived.',
    ],
    [
      { kind: 'called', api: 'pay', method: 'POST', path: '/c', count: 1, status: 201 },
      { count: 1 },
      'pay receives POST /c exactly 1 time, answered 201.',
      'Seen 1 time.',
    ],
    [{ kind: 'fault', action: 'stop', service: 'db' }, {}, 'db is stopped.', 'Done.'],
    [
      { kind: 'fault', action: 'error', api: 'pay' },
      {},
      'The pay API answers with an error.',
      'Done.',
    ],
    [
      { kind: 'realtime', within: 2, match: { type: 'm' } },
      { count: 3 },
      'A message back where type is "m", within 2 seconds.',
      'It arrived (message 3 on the connection).',
    ],
    [
      { kind: 'browser' },
      { screenshots: [{}], videos: 1 },
      'The browser can do this on the page.',
      'It did. 1 screenshot and 1 video were kept.',
    ],
    [
      { kind: 'wait', within: 30, poll: { kind: 'request', expect: { status: 200 } } },
      { status: 200 },
      'Within 30 seconds: an answer with status 200.',
      'The answer had status 200.',
    ],
  ];
  for (const [step, seen, want, got] of table)
    assert.deepEqual([expected(step), happened(step, seen)], [want, got], textValue(step['kind']));
  assert.equal(happened({ kind: 'run' }, null), 'It held.');
  assert.equal(
    expected({ kind: 'wait', within: 9, poll: { kind: 'run' } }),
    'Within 9 seconds: the command ends with code 0.',
  );
});

test('the failures table lists the cases that broke something on purpose', () => {
  const fault = reportStep({
    asked: { kind: 'fault', action: 'error' },
    says: 'Payments answers 500.',
    state: 'ok',
  });
  const cases = [
    reportCase({
      title: 'Held',
      why: 'No order is lost.',
      status: 'passed',
      steps: [fault, reportStep({ asked: { kind: 'fault', action: 'restore' }, says: 'Restore.' })],
    }),
    reportCase({ title: 'Plain', steps: [reportStep({ asked: { kind: 'request' } })] }),
    reportCase({
      title: 'Broke',
      why: 'w',
      status: 'failed',
      steps: [fault, reportStep({ state: 'failed', happened: 'It failed: no.' })],
    }),
  ];
  assert.deepEqual(failureRows(cases), [
    {
      title: 'Held',
      broken: 'Payments answers 500.',
      expected: 'No order is lost.',
      happened: 'Every step held.',
    },
    { title: 'Broke', broken: 'Payments answers 500.', expected: 'w', happened: 'It failed: no.' },
  ]);
});

test('a header the run record already hid is not collected again, so the count is only what the page builder replaced', (t) => {
  const root = tempProject(t);
  const scenarios = [
    {
      saw: {
        headers: {
          authorization: 'Bearer <redacted>',
          'set-cookie': 'sid=<redacted>; theme=ordinary-value',
        },
      },
    },
  ];
  const { secrets } = collectSecrets(root, { scenarios });
  assert.deepEqual(
    secrets.filter((s) => s.includes('<redacted>')),
    [],
  );
  assert.ok(
    secrets.includes('ordinary-value'),
    'the other cookie of the same header is still hidden',
  );
});

test('the page says a missing check run once, drops markdown from problems, names a video plainly and lets table cells wrap', () => {
  const model = hostileModel('x');
  setField(model, 'verdict', 'FAILED');
  setField(model, 'problems', [
    'send changed, and **Changes behaviour:** in the scope does not list it',
  ]);
  setField(model, 'checks', { results: [], note: 'No check run is recorded for this phase.' });
  setField(must(model.cases[0]), 'videos', [{ name: 'send-message-a-person-e29a4-age', asset: 0 }]);
  const html = render(model, {
    css: readFileSync(
      fileURLToPath(new URL('../templates/proof/report.css', import.meta.url)),
      'utf8',
    ),
    js: '',
    src: () => 'assets/a.webm',
    reportId: 'r',
    replaced: 0,
  });
  assert.equal(count(html, 'No check run is recorded for this phase.'), 1);
  assert.ok(
    html.includes('<li>send changed, and the plan for this phase does not say it should</li>'),
  );
  assert.ok(
    html.includes('<figcaption>Video of this case</figcaption>') && !html.includes('e29a4'),
  );
  assert.match(html, /\ntd \{ overflow-wrap: anywhere; \}/);
});
