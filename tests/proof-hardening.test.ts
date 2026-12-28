// The cases the phase 11 code review broke the report, the redaction and the gate with.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { phaseTitle } from '../src/proof';
import { buildModel } from './proof-calls';
import { renameRetry } from './proof-calls';
import {
  parseEnv,
  MAX_PER_LINE,
  beforeNext,
  urlPasswords,
  fillReferences,
  readEnv,
  secretParts,
  linesOf,
  withDefaults,
  unclear,
} from '../src/sim';
import { makeRedactor, MAX_SECRETS, ordinary, parseJson } from '../src/kernel';
import { MAX_ENV_FILES, collectSecrets } from '../src/sim/io';
import { proofFile, writeProof, judgeProof } from '../src/proof/io/record';
import { sealedFacts, type Compared } from '../src/proof/record';
import { cutTo, lastChars } from '../src/sim';
import { decide } from './gate-calls';
import { recordReview } from '../src/gate/io';
import { runOnce } from '../src/sim/io';
import { onlineSetup } from '../src/sim/io';
import { benchOf } from './bench';
import { isRecord, setField, sha256, textValue } from '../src/kernel';
import { PASS, parsed, put, readAll, tempProject, range } from './helpers';
import { ask, folder, page, proof, proofRig } from './proof-rig';
import { scenario, type Rig } from './sim-run-fake';
import type { BinaryToTextEncoding } from 'node:crypto';
import type { RunRecord } from '../src/sim/scenarios/run-record';
import { first, must } from './guards';
import { runRecord } from './records';

const hidden = (envLine: string, said: string) => {
  const found = parseEnv(envLine)
    .map(([, v]) => v)
    .filter((v) => v.length >= 6);
  return (
    makeRedactor(found).text(`connecting with ${said} now`) === 'connecting with <redacted> now'
  );
};
const approveWith = (rig: Rig, change: object) => {
  const file = join(rig.root, '.phaseproof/config.json');
  writeFileSync(
    file,
    JSON.stringify({ ...parsed(readFileSync(file, 'utf8'), isRecord), ...change }),
  );
  const r = rig.bench.cli(rig.root, 'approve', '01');
  assert.equal(r.code, 0, r.err);
};
type Manifested = Readonly<Record<string, unknown>>;
const sim = (rig: Rig, change: (manifest: Manifested) => object) => {
  const file = join(rig.root, 'sim/sim.json');
  writeFileSync(file, JSON.stringify(change(parsed(readFileSync(file, 'utf8'), isRecord))));
};
const recorded = (rig: Rig) => existsSync(proofFile(rig.root, '01'));
const envProject = async (
  t: TestContext,
  env: string,
  extra: Parameters<typeof proofRig>[1] = {},
) => {
  const rig = await proofRig(t, { files: { '.gitignore': '.env\n' }, ...extra });
  writeFileSync(join(rig.root, '.env'), env);
  return rig;
};

test('a quoted env value ends at its first closing quote, and every other way to read a line is hidden too', () => {
  const quoted: [string, string][] = [
    ["P='abc123def456' # don't share", 'abc123def456'],
    ['P="abc123def456" # the "main" key', 'abc123def456'],
    ['P="ab\\"cd12345"', 'ab"cd12345'],
    ['P="ab\\"cd12345"', 'ab\\"cd12345'],
    ['P=abc123def456\t# note', 'abc123def456'],
    ['P=`abc123def456` # `old`', 'abc123def456'],
    ['export A=abc123def456; export B=zzz123def456', 'abc123def456'],
    ['export A=abc123def456; export B=zzz123def456', 'zzz123def456'],
    ["A='abc123def456'; B='zzz123def456'", 'zzz123def456'],
    ['P="never closed\nNEXT=abc123def456', 'abc123def456'],
  ];
  for (const [line, said] of quoted) assert.ok(hidden(line, said), `${line} -> ${said}`);
  const t0 = Date.now();
  parseEnv(`A="\n${'B=1\n'.repeat(5e4)}${';C='.repeat(5e4)}`);
  assert.ok(Date.now() - t0 < 5000, `${Date.now() - t0} ms`);
});

// Every word the page and the record use for themselves, as the value of an env file.
for (const word of [
  'images',
  'checks',
  'videos',
  'service',
  'status',
  'passed',
  'PASSED',
  'failed',
  'changed',
  'sealed',
  'request',
]) {
  test(`an env value "${word}" breaks neither the page nor the verdict`, async (t) => {
    const rig = await envProject(t, `S3_BUCKET=${word}\n`, {
      door: () => ({ body: { note: `the ${word} bucket` } }),
    });
    const r = await proof(rig);
    assert.equal(r.code, 0, r.err + r.out);
    assert.match(r.out, /verdict: PASSED\. 1 of 1 cases passed/);
    const html = page(rig.root);
    assert.ok(html.includes('<strong>PASSED</strong>') && html.includes('<title>Passed'));
    assert.ok(html.includes('class="badge">Passed</span>'), 'the status of the case');
    assert.ok(html.includes('An answer with status 200.'), "phaseproof's own sentence");
    assert.ok(!html.includes(`the ${word} bucket`), 'still hidden in what the project said');
    const kept = parsed(readFileSync(proofFile(rig.root, '01'), 'utf8'), isRecord);
    assert.equal(kept['result'], 'pass');
  });
}

test('a secret planted in every field the project fills is nowhere on the page', async (t) => {
  const s = 'zk9-planted-everywhere';
  const rig = await proofRig(t, {
    approve: false,
    scope: `**Proof:** required\n\n**Goal2:** x`,
    scenarios: {
      [`case-${s}`]: scenario(
        [
          {
            kind: 'request',
            says: `Ask ${s}`,
            method: 'GET',
            path: `/${s}`,
            expect: { status: 200, json: { [s]: s } },
            capture: { name: s.replaceAll('-', ''), pick: { v: `json.${s}` } },
          },
        ],
        { title: `T ${s}`, why: `W ${s}`, manual: [`M ${s}`] },
      ),
    },
    door: () => ({ body: { [s]: s } }),
    manifest: { redact: [s, s.replaceAll('-', '')] },
  });
  put(
    rig.root,
    'phases/phase-01-auth/scope.md',
    `# Phase 01 - ${s}\n\n**Goal:** ${s}\n\n**Done when:** x\n\n**Proof:** required\n`,
  );
  put(
    rig.root,
    '.phaseproof/stack.json',
    JSON.stringify({ entries: [{ kind: 'database', name: s, folder: s }] }),
  );
  put(rig.root, 'print.mjs', `console.log('${s}');\n`);
  approveWith(rig, { checks: [`node print.mjs ${s}`] });
  assert.equal(rig.bench.cli(rig.root, 'check').code, 0);
  const r = await proof(rig);
  assert.equal(r.code, 0, r.err + r.out);
  assert.ok(!r.out.slice(r.out.indexOf('--- report')).includes(s), r.out);
  const html = page(rig.root);
  for (const form of [s, s.replaceAll('-', '')])
    assert.ok(!html.includes(form), html.slice(html.indexOf(form) - 200, html.indexOf(form) + 50));
});

test('a proof whose page cannot be written leaves no record behind and says so in one line', async (t) => {
  const rig = await proofRig(t);
  assert.equal((await proof(rig)).code, 0);
  rmSync(join(rig.root, '.phaseproof/proof'), { recursive: true });
  put(rig.root, '.phaseproof/proof', 'in the way');
  const r = await proof(rig);
  assert.equal(r.code, 1);
  assert.match(r.err, /the report could not be written: .*No proof record was written/);
  assert.doesNotMatch(r.err, /\n\s+at /);
  assert.ok(!recorded(rig));
});

test('an invalid sim.json is refused with its own error and no page is written', async (t) => {
  const rig = await proofRig(t, {
    manifest: { redact: ['Project Nightjar'] },
    door: () => ({ body: { note: 'Project Nightjar' } }),
  });
  assert.equal((await proof(rig)).code, 0);
  const good = page(rig.root);
  assert.ok(!good.includes('Project Nightjar'));
  for (const bad of [
    { redact: 'Project Nightjar' },
    { redact: ['Project Nightjar', 12345] },
    '{ "redact": ["Project Nightjar"], ',
  ]) {
    if (typeof bad === 'string') writeFileSync(join(rig.root, 'sim/sim.json'), bad);
    else sim(rig, (m) => ({ ...m, ...bad }));
    const r = await proof(rig, '--no-run');
    assert.equal(r.code, 1, JSON.stringify(bad));
    assert.match(r.err, /sim\/sim\.json.*No page is written/s);
    assert.equal(page(rig.root), good);
  }
});

test('the redact list is never cut by a limit, and skipped env files and values are said on the page and in the output', async (t) => {
  const many = tempProject(t);
  for (const i of range(MAX_ENV_FILES + 3))
    put(many, `svc${String(i).padStart(3, '0')}/.env`, `K=secret-value-${i}\n`);
  put(many, 'a/b/c/d/e/f/.env', 'K=deep-secret-1');
  put(many, 'dist/.env', 'K=dist-secret-1');
  const found = collectSecrets(many, { manifest: { redact: ['Project Nightjar'] } });
  assert.equal(found.secrets[0], 'Project Nightjar');
  assert.ok(found.secrets.includes('dist-secret-1'));
  assert.equal(found.skipped.length, 5);

  const values = tempProject(t);
  put(
    values,
    '.env',
    Array.from({ length: MAX_SECRETS + 5 }, (_, i) => `K${i}=secret-value-${i}`).join('\n'),
  );
  const cut = collectSecrets(values, { manifest: { redact: ['Project Nightjar'] } });
  assert.deepEqual(
    [cut.secrets.length, cut.dropped, cut.secrets[0]],
    [MAX_SECRETS, 6, 'Project Nightjar'],
  );

  const rig = await envProject(
    t,
    Array.from({ length: MAX_SECRETS + 5 }, (_, i) => `K${i}=secret-value-${i}`).join('\n'),
    { manifest: { redact: ['abc'] } },
  );
  const r = await proof(rig);
  assert.equal(r.code, 0, r.err);
  for (const text of [r.out, page(rig.root)]) {
    assert.match(text, /5 secret values skipped, over the limit of 2000/);
    assert.match(
      text,
      /1 entry under (&quot;|")redact(&quot;|") in sim\.json is shorter than 6 characters and is not used/,
    );
  }
});

test('a secret written with \\u escapes, as Go and Python write JSON, is hidden', () => {
  const go = makeRedactor(['pa&ss<w>ord1']);
  for (const form of ['pa\\u0026ss\\u003cw\\u003eord1', 'pa\\u0026ss\\u003Cw\\u003Eord1'])
    assert.equal(go.text(`"${form}"`), '"<redacted>"', form);
  const py = makeRedactor(['pässwörd12']);
  for (const form of ['p\\u00e4ssw\\u00f6rd12', 'p\\u00E4ssw\\u00F6rd12'])
    assert.equal(py.text(`"${form}"`), '"<redacted>"', form);
  assert.equal(makeRedactor(['pä&sswörd1']).text('"p\\u00e4\\u0026ssw\\u00f6rd1"'), '"<redacted>"');
});

// Shell and env files put several assignments on one line in many ways. Each secret has to be found through a real report build.
const [ID, CODE] = ['zzz999yyy888', 'abc123def456'];
const PAIR = [ID, CODE];
const BOTH: [string, string[]][] = [
  [`export PARTNER_ID=${ID} PARTNER_CODE=${CODE}`, PAIR],
  [`export PARTNER_ID=${ID} && export PARTNER_CODE=${CODE}`, PAIR],
  [`export PARTNER_ID=${ID}; export PARTNER_CODE=${CODE}`, PAIR],
  [`export PARTNER_ID=${ID} || export PARTNER_CODE=${CODE}`, PAIR],
  [`if x; then export T=${CODE}; fi`, [CODE]],
  [`A="${ID}" B=${CODE}`, PAIR],
  [`A="${ID}"B="${CODE}"`, PAIR],
  [`A='${ID}'&&B=${CODE}`, PAIR],
  [`T=${CODE}== NEXT=${ID}`, [`${CODE}==`, ID]],
  [
    `CALLBACK=https://h.example/cb?id=1&sig2=${CODE} NEXT=${ID}`,
    [`https://h.example/cb?id=1&sig2=${CODE}`, ID],
  ],
  [`Q=${CODE}&page=2 NEXT=${ID}`, [`${CODE}&page=2`, ID]],
];
const SHELL: [string, string[]][] = [
  [`T=${CODE} some-command`, [CODE]],
  [`(T=${CODE})`, [CODE]],
  [`T=${CODE}|tee out`, [CODE]],
];

test('every secret of a line with several assignments, or shell around one, appears 0 times in the report folder', async (t) => {
  const said = [
    ID,
    CODE,
    `${CODE}==`,
    `${CODE}&page=2`,
    `https://h.example/cb?id=1&sig2=${CODE}`,
    'Orders are open',
  ];
  const rig = await proofRig(t, {
    files: { '.gitignore': '.env\n.envrc\n' },
    door: () => ({ body: { said } }),
  });
  assert.equal((await proof(rig)).code, 0);
  assert.ok(readAll(folder(rig.root)).includes(CODE), 'on the page while no env file names it');
  const files: [string, [string, string[]][]][] = [
    ['.env', BOTH],
    ['.envrc', [...BOTH, ...SHELL]],
  ];
  for (const [file, cases] of files) {
    for (const [line, secrets] of cases) {
      writeFileSync(join(rig.root, file), `${line}\n`);
      assert.equal((await proof(rig, '--no-run')).code, 0);
      const all = readAll(folder(rig.root));
      for (const secret of secrets)
        assert.ok(
          !all.includes(secret) && !all.includes(secret.replaceAll('&', '&amp;')),
          `${file}: ${line} -> ${secret}`,
        );
    }
    rmSync(join(rig.root, file));
  }
  writeFileSync(join(rig.root, '.env'), 'TITLE=Orders are open\n');
  assert.equal((await proof(rig, '--no-run')).code, 0);
  assert.ok(!readAll(folder(rig.root)).includes('Orders are open'));
  writeFileSync(join(rig.root, '.env'), 'TITLE=Orders service\n');
  assert.equal((await proof(rig, '--no-run')).code, 0);
  assert.ok(
    readAll(folder(rig.root)).includes('Orders are open'),
    'a word of an unquoted .env value is not a secret of its own',
  );
});

test('a line with more assignments than are read is named on the page and in the output, and a long one stays quick', async (t) => {
  const line = Array.from({ length: MAX_PER_LINE + 1 }, (_, i) => `K${i}=value-number-${i}`).join(
    ' ',
  );
  const rig = await envProject(t, `${line}\n`);
  const r = await proof(rig);
  for (const text of [r.out, page(rig.root)])
    assert.match(text, /1 env file has a line with more than 50 assignments \(\.env\)/);
  const exact = await envProject(t, `${line.slice(0, line.lastIndexOf(' '))}\n`);
  assert.doesNotMatch((await proof(exact)).out, /assignments/);
  const t0 = Date.now();
  for (const long of [
    'a'.repeat(1 << 20),
    'a='.repeat(1 << 19),
    ' A=x'.repeat(1 << 18),
    `A=${' '.repeat(1 << 20)}B=1`,
    `A=${'; export'.repeat(1 << 17)} B=1`,
    `A=${'${a:-'.repeat(1 << 17)}${'}'.repeat(1 << 17)}`,
    'A="'.repeat(1 << 18),
    `A=${"'\\\\".repeat(1 << 18)}`,
  ])
    parseEnv(long, { shell: true });
  assert.ok(Date.now() - t0 < 5000, `${Date.now() - t0} ms`);
});

test('a tab or return escaped in a quoted value, and a quote written as \\u0022 or \\u0027, are hidden', () => {
  const values = parseEnv('P="abc\\tdef123"\nQ="ghi\\rjkl456"').map(([, v]) => v);
  assert.ok(
    values.includes('abc\tdef123') && values.includes('ghi\rjkl456'),
    JSON.stringify(values),
  );
  const r = makeRedactor([`pa"ss'word1`]);
  for (const form of ['pa\\u0022ss\\u0027word1', "pa\\u0022ss'word1"])
    assert.equal(r.text(`"${form}"`), '"<redacted>"', form);
});

test('what joins an assignment to the next is taken off its text', () => {
  const joined: [string, string][] = [
    ['abc && export ', 'abc'],
    ['abc || ', 'abc'],
    ['abc;', 'abc'],
    ['export ', ''],
    ['abc.export', 'abc.export'],
    ['reexport', 'reexport'],
    ['', ''],
  ];
  for (const [text, want] of joined) assert.equal(beforeNext(text), want, JSON.stringify(text));
});

// The code review's inputs. S, B and K stand for a plain, a base64 and a dotted secret, a fresh one in every case so none hides for another.
// The value is what a shell puts in the variable (checked against bash below). 'hidden': gone from the page, no note. 'named': the report names the file and variable.
type More = { bash?: boolean; env?: string; name?: string; note?: boolean };
const TABLE: [string, string, string, More?][] = [
  ['export T=S U=zz1', 'S', 'hidden'],
  ['export T=B U=zz1', 'B', 'hidden'],
  ['export U=zz1 T=B', 'B', 'hidden'],
  ['export T=B && export U=zz1', 'B', 'hidden'],
  ['T=B; U=zz1', 'B', 'hidden'],
  ['T=B', 'B', 'hidden'],
  ['T=B U=zz1', 'B', 'hidden'],
  ['T=B && U=zz1', 'B', 'hidden'],
  ['T=K U=zz1', 'K', 'hidden'],
  ['T=K && U=zz1', 'K', 'hidden'],
  ['export T=K && export U=zz1', 'K', 'hidden'],
  ['T=K', 'K', 'hidden'],
  ['export T="B" U=\'zz1\'', 'B', 'hidden'],
  ["export T='K' U=\"zz1\" # don't", 'K', 'hidden'],
  ['export U="a b" T=S', 'S', 'hidden'],
  ["export U=\"it's\" T='S'", 'S', 'hidden'],
  ['export U=\'say "hi"\' T="S"', 'S', 'hidden'],
  ['export U="a=b c=d" T="S"', 'S', 'hidden'],
  ['declare -x T=S', 'S', 'hidden'],
  ['readonly T=S U=1', 'S', 'hidden'],
  ['env T=S node x', 'S', 'hidden', { bash: false }],
  ['[ -f x ] || T=S', 'S', 'hidden'],
  ['[ -f x ] && T=S', 'S', 'hidden', { bash: false }],
  ['{ export T=S; }', 'S', 'hidden'],
  ['export T=S\\', 'S', 'named', { bash: false }],
  ['export U=1 \\\n  T=S \\\n  V=2', 'S', 'named'],
  ['export T=\\\nS', 'S', 'named'],
  ['export T=${T:-S}', 'S', 'hidden'],
  ['export T=${T:=S}', 'S', 'hidden'],
  ['export T="${T:-S}"', 'S', 'hidden'],
  ['export T=abc"123"S', 'abc123S', 'named', { env: 'hidden' }],
  ["export T=abc''S", 'abcS', 'named', { env: 'hidden' }],
  ["export T=$'S'", 'S', 'named'],
  ['export T="$(echo S)"', 'S', 'named'],
  ['export T=`echo S`', 'S', 'named'],
  ['T+=S', 'S', 'named'],
  ['export T=S>/dev/null', 'S', 'named', { env: 'hidden' }],
  ['T=S&', 'S', 'hidden', { bash: false }],
  ['T=S\tU=1', 'S', 'hidden'],
  ['\texport\tT=S\tU=1', 'S', 'hidden'],
  ['# old: T=S', 'S', 'comment'],
  ['#T=S', 'S', 'comment'],
  ['case x in x) T=S;; esac', 'S', 'hidden'],
  ['T=(S other)', 'S', 'named'],
  ['export T=S#x U=1', 'S#x', 'hidden'],
  ['T="S" cmd --flag=1', 'S', 'hidden', { bash: false }],
  ['export T="S",U=1', 'S,U=1', 'named'],
  ['export  T="S\n"\nU=1', 'S', 'hidden', { bash: false }],
  ['export T="abc\\\nS"', 'abcS', 'named'],
  ['export A_B-c=1 T=S', 'S', 'hidden', { bash: false }],
  ['T=abc\\S', 'abcS', 'named', { env: 'hidden' }],
  ['export U=http://h/?a=1\\&T=S V=1', 'S', 'named', { name: 'U', bash: false, env: 'hidden' }],
  // Defaults: the default itself, and the value with it put in.
  ['T=${X-S}', 'S', 'hidden'],
  ['T="${X=S}"', 'S', 'hidden'],
  ['T=${X:+S}', 'S', 'hidden', { bash: false }],
  ['T="${X+S}"', 'S', 'hidden', { bash: false }],
  ['T=${X:-${Y:-S}}', 'S', 'hidden'],
  ['T="${X:-pre-${Y-S}}"', 'S', 'hidden'],
  ['T=postgres://u:${PW:-S}@h/db', 'S', 'hidden'],
  ['T="postgres://u:${PW:-S}@h/db"', 'postgres://u:S@h/db', 'hidden'],
  ['T=pre-${X:-S}-post', 'pre-S-post', 'hidden'],
  // Not understood.
  ['T="S".tail', 'S.tail', 'named'],
  ['T="a `id` S"', 'S', 'named', { bash: false }],
  // Another variable of the line is named, the one with the secret is not.
  ['export T="S" U=$(id)', 'S', 'hidden', { note: true }],
  // Only quoted, so no note.
  ["T='S$(x`\\'", 'S$(x`\\', 'hidden'],
  ['T="p\\\\w>S"', 'p\\w>S', 'hidden'],
];
const SECRETS: Readonly<Record<'S' | 'B' | 'K' | string, (n: string) => string>> = {
  S: (n: string) => `zq${n}abc123def456`,
  B: (n: string) => `wJalr${n}XUtn/K7MDENG+bPxRfiCYEXkey9==`,
  K: (n: string) => `sk.live_${n}f8a/b7c6d5e4=tail99`,
};
// f: the file the case is written to, so that .env and .envrc never share a secret.
const filledFor = (f: number) =>
  TABLE.map(([input, value, outcome, more = {}], i) => {
    const fill = (text: string) =>
      text.replace(/(?<![A-Za-z_])[SBK](?![A-Za-z_-])|(?<=abc|pre-|x-)S/g, (c) =>
        must(SECRETS[c])(`${String(i).padStart(2, '0')}${f}`),
      );
    // Where a .env reader takes the text as written, that text is the value.
    const literal = f === 0 && more.env && !more.name ? input.slice(input.indexOf('=') + 1) : value;
    return {
      input: fill(input),
      value: fill(literal),
      name: more.name ?? 'T',
      bash: more.bash !== false,
      note: Boolean(more.note),
      outcome: f === 0 && more.env ? more.env : outcome,
    };
  });

test(
  'the table says what a shell reads',
  { skip: process.platform === 'win32' ? 'needs bash' : false },
  (t) => {
    const dir = tempProject(t);
    for (const c of filledFor(1).filter((x) => x.bash && x.outcome !== 'comment')) {
      put(dir, 'case.sh', `${c.input}\n`);
      const read = spawnSync(
        'bash',
        ['-c', 'unset T U V X Y PW HOST; . ./case.sh >/dev/null 2>&1; printf %s "$T"'],
        { cwd: dir, encoding: 'utf8' },
      ).stdout.replace(/\n$/, '');
      const said = c.input.includes('${X:+') || c.input.includes('${X+') ? '' : c.value;
      assert.ok(
        read === said || (said && read.includes(said)),
        `${JSON.stringify(c.input)}: bash has ${JSON.stringify(read)}`,
      );
    }
  },
);

test('every input of the code review is hidden or named, in .env and .envrc', async (t) => {
  const files = ['.env', '.envrc'];
  const all = files.flatMap((file, f) =>
    filledFor(f).map((c, i) => ({ ...c, file, at: `${file.slice(1)}${i}` })),
  );
  const said = all.map((c) => `${c.at}[${c.value}]q`);
  // The page cuts a long answer, so the values come back a few to a step.
  const PER = 12;
  const steps = Array.from({ length: Math.ceil(said.length / PER) }, (_, k) => ({
    kind: 'request',
    says: `Part ${k}.`,
    method: 'GET',
    path: `/part${k}`,
    expect: { status: 200 },
  }));
  const rig = await proofRig(t, {
    files: { '.gitignore': '.env\n.envrc\n' },
    scenarios: { health: scenario(steps) },
    door: (q) => ({
      body: { said: said.slice(Number(textValue(q.url).slice(5)) * PER).slice(0, PER) },
    }),
  });
  for (const c of all) put(rig.root, `${c.at}/${c.file}`, `${c.input}\n`);
  const r = await proof(rig);
  assert.equal(r.code, 0, r.err);
  const html = page(rig.root);
  const wrong = [];
  for (const c of all) {
    const from = html.indexOf(`${c.at}[`);
    const shown = html.slice(from + c.at.length + 1, html.indexOf(']q', from));
    const hidden = shown === '&lt;redacted&gt;';
    const note = html.split('<p class="note">').find((n) => n.startsWith(`${c.at}/${c.file}: `));
    const named = note
      ? note
          .slice(note.indexOf('value of ') + 9, note.indexOf(' is written'))
          .split(', ')
          .includes(c.name)
      : false;
    const right =
      c.outcome === 'hidden'
        ? hidden && !named && (c.note || !note)
        : c.outcome === 'named'
          ? named
          : !hidden && !note;
    if (!right)
      wrong.push(
        `${c.file} ${JSON.stringify(c.input)}: expected ${c.outcome}, page shows ${shown}${named ? ', named' : note ? ', a note' : ''}`,
      );
  }
  assert.deepEqual(wrong, []);
});

// What an env reader must not take for a secret: query words, list words and the words of a comment, which the tester has to read.
test('ordinary settings, queries and comments leave the page readable', async (t) => {
  const env = `NODE_ENV=production
DATABASE_URL=postgres://app:s3cretpw-db@db.internal:5432/shop?sslmode=require&schema=public&connection_limit=5
MONGO_URL=mongodb://localhost:27017/shop?authSource=orders&retryWrites=true&w=majority
AUTHOR="Orders team"
JDBC_URL=jdbc:postgresql://localhost/shop?user=orders&ssl=false
JAVA_OPTS=-Xmx512m -Dspring.profiles.active=default
FEATURES=search=enabled,checkout=disabled
CORS_ORIGIN=http://localhost:3000,https://shop.example.com
# set status=pending to test
   # and mode=majority
PORT=3000 # set status=pending to test
NAME="shop" # then mode=majority, never KEY=$(x)
AWS_REGION=us-east-1
API_BASE=https://api.example.com/orders
LOG_STYLE=\${LOG_STYLE:-production}
BIND_HOST="\${BIND_HOST:-localhost}"
SMTP_FROM="Orders <orders@example.com>"
S3_BUCKET=orders-v2-images
CALLBACK_URL=http://localhost:3000/auth/callback
`;
  const said =
    'login require, public, orders, majority, pending, default, production on localhost, Orders, disabled';
  for (const file of ['.env', '.envrc']) {
    const rig = await proofRig(t, {
      files: { '.gitignore': '.env\n.envrc\n' },
      scenarios: {
        health: {
          ...ask('/orders', 'Placing an order.'),
          manual: ['Open http://localhost:3000', 'Open http://localhost:3000/orders'],
        },
      },
      door: () => ({ body: { said, region: 'in us-east-1 at /orders now' } }),
    });
    // A shell takes TITLE=Orders there; a .env reader takes the rest of the line.
    put(rig.root, file, file === '.env' ? `${env}A=1 TITLE=Orders service\n` : env);
    const r = await proof(rig);
    assert.equal(r.code, 0, r.err);
    assert.ok(page(rig.root).includes(said), file);
    assert.ok(!page(rig.root).includes('us-east-1') && page(rig.root).includes('/orders'), file);
    assert.ok(
      page(rig.root).includes('Open http://localhost:3000<') &&
        page(rig.root).includes('Open http://localhost:3000/orders<'),
      file,
    );
    // A bucket called orders-v2-images does not make the request path the start of a cut-off secret.
    assert.ok(
      !page(rig.root).includes('/<redacted>') && !page(rig.root).includes('/&lt;redacted&gt;'),
      file,
    );
    assert.doesNotMatch(r.out, /note:|warning:/);
  }
});

// Round 4: what an app would print for each file. Nothing of the secret may be left, however well the line is read.
const PRINTED: [string, string][] = [
  [
    'DB_HOST=db1\nDB_PORT=5432\nT=postgres://app:abc123def456@${DB_HOST}:${DB_PORT}/orders',
    'postgres://app:abc123def456@db1:5432/orders',
  ],
  [
    'DB_HOST=db1\nDB_PORT=5432\nT="postgresql://app:abc123def456@$DB_HOST:$DB_PORT/orders"',
    'postgresql://app:abc123def456@db1:5432/orders',
  ],
  [
    'DB_HOST=db1\nT=postgres://app:abc123def456@${DB_HOST}:5432/orders',
    'postgres://app:abc123def456@db1:5432/orders',
  ],
  [
    'H=api.example.com\nT=https://bot:abc123def456@${H}/hook',
    'https://bot:abc123def456@api.example.com/hook',
  ],
  ['DB_PORT=5432\nT=postgres://app:abc123def456@${DB_HOST:-db1}:${DB_PORT}/orders', 'abc123def456'],
  ['DB_PORT=5432\nT=mysql://app:abc123def456@db1:${DB_PORT:-3306}/orders', 'abc123def456'],
  ['P=live\nT=sk_${P}_abc123def456', 'sk_live_abc123def456'],
  ['T=abc123def456$xyz', 'abc123def456'],
  ['T="abc123def456$SUFFIX"', 'abc123def456'],
  [': "${T:=abc123def456}"', 'abc123def456'],
  [': ${T:=abc123def456}\nexport T', 'abc123def456'],
  ['export "T=abc123def456"', 'abc123def456'],
  ["export 'T=abc123def456'", 'abc123def456'],
  ['export T=${T:-"abc123def456"}', 'abc123def456'],
  ['export T="${T:-"abc123def456"}"', 'abc123def456'],
  ['export T="$(echo abc123def456)"', 'abc123def456'],
  ['T=(a abc123def456)', 'abc123def456'],
  ['if [ -z "$T" ]; then\n  export T=abc123def456\nfi', 'abc123def456'],
  ['T="abc123def456";export T', 'abc123def456'],
  ['export T="abc123def456" || true', 'abc123def456'],
  [
    "T='Server=db;User Id=sa;Password=abc123def456;'",
    'Server=db;User Id=sa;Password=abc123def456;',
  ],
  [
    'T="-----BEGIN KEY-----\nMIIabc123def456xyzQ\nqq12abcd==\n-----END KEY-----"',
    'MIIabc123def456xyzQ',
  ],
  [
    'T="-----BEGIN KEY-----\\nMIIabc123def456xyzQ\\n-----END KEY-----\\n"',
    '-----BEGIN KEY-----\nMIIabc123def456xyzQ\n-----END KEY-----\n',
  ],
  ['T=\'{"type":"sa","key":"abc123def456"}\'', '{"type":"sa","key":"abc123def456"}'],
  ['T: abc123def456', 'abc123def456'],
  ['T = "abc123def456"', 'abc123def456'],
  ["export T='abc123def456' # it's", 'abc123def456'],
  ['T=abc123def456 # rotate; X=1', 'abc123def456'],
  ['export T="abc123def456" && echo "loaded"', 'abc123def456'],
  ['T="ab c123def456"', 'ab c123def456'],
  ['T=ab c123def456', 'ab c123def456'],
  ['T=pa$$w0rd99x', 'pa$$w0rd99x'],
  ["T='pa\\$w0rd99x'", 'pa\\$w0rd99x'],
  ['T="pa\\$w0rd99x"', 'pa$w0rd99x'],
  ['T=p@ss#w0rd99', 'p@ss#w0rd99'],
  ['T="p@ss #w0rd99"', 'p@ss #w0rd99'],
  ['T=C:\\keys\\abc123', 'C:\\keys\\abc123'],
  ['export T="abc123def456"; export U="$(pwd)"', 'abc123def456'],
  ['set -a\nT=abc123def456\nset +a', 'abc123def456'],
  ['export T="abc123def456"\r', 'abc123def456'],
  [
    'T="line1secret\n# not a comment 99\nline3secret"',
    'line1secret\n# not a comment 99\nline3secret',
  ],
];
const SECRET_PARTS = /abc123def456|c123def456|abc123|w0rd99|line1secret|line3secret/g;

test('every input of the fourth review leaves nothing of its secret, in .env and .envrc', async (t) => {
  const all = ['.env', '.envrc'].flatMap((file, f) =>
    PRINTED.map(([text, printed], i) => {
      const own = (x: string) =>
        x.replace(SECRET_PARTS, (m) => `zq${String(i).padStart(2, '0')}${f}${m}`);
      return {
        file,
        at: `${file.slice(1)}${i}`,
        text: own(text),
        printed: own(printed),
        secrets: must(
          own(printed).match(
            /zq\d{3}(?:abc123def456|c123def456|abc123|w0rd99|line1secret|line3secret)/g,
          ),
        ),
      };
    }),
  );
  const said = all.map((c) => `${c.at}[${c.printed}]`);
  const PER = 10;
  const steps = Array.from({ length: Math.ceil(said.length / PER) }, (_, k) => ({
    kind: 'request',
    says: `Part ${k}.`,
    method: 'GET',
    path: `/part${k}`,
    expect: { status: 200 },
  }));
  const rig = await proofRig(t, {
    files: { '.gitignore': '.env\n.envrc\n' },
    scenarios: { health: scenario(steps) },
    door: (q) => ({
      body: { said: said.slice(Number(textValue(q.url).slice(5)) * PER).slice(0, PER) },
    }),
  });
  for (const c of all) put(rig.root, `${c.at}/${c.file}`, `${c.text}\n`);
  const r = await proof(rig);
  assert.equal(r.code, 0, r.err);
  const html = page(rig.root);
  for (const c of all) assert.ok(html.includes(`${c.at}[`), `${c.at} is on the page`);
  assert.deepEqual(
    all.flatMap((c) =>
      c.secrets.filter((x) => html.includes(x)).map(() => `${c.file} ${JSON.stringify(c.text)}`),
    ),
    [],
  );
});

test('a database URL with host and port references hides its password in the page, the check output and the zip', async (t) => {
  const urls: [string, string][] = [
    ['.env', 'onlyletters'],
    ['.envrc', 'abc123def456'],
  ];
  for (const [file, password] of urls) {
    const url = `postgres://app:${password}@db1:5432/orders`;
    const rig = await proofRig(t, {
      approve: false,
      files: {
        '.gitignore': '.env\n.envrc\n',
        'p.mjs': `console.log('connecting to ${url} now');\n`,
      },
      door: () => ({ body: { url } }),
    });
    put(
      rig.root,
      file,
      `DB_HOST=db1\nDB_PORT=5432\nDATABASE_URL=postgres://app:${password}@\${DB_HOST}:\${DB_PORT}/orders\n`,
    );
    approveWith(rig, { checks: ['node p.mjs'] });
    assert.equal(rig.bench.cli(rig.root, 'check').code, 0);
    const r = await proof(rig, '--zip');
    assert.equal(r.code, 0, r.err);
    assert.doesNotMatch(r.out, /note:|warning:/);
    assert.ok(!readAll(folder(rig.root)).includes(password), file);
    const zipped = spawnSync(
      'unzip',
      ['-p', join(rig.root, '.phaseproof/proof/proof-phase-01.zip')],
      { encoding: 'utf8', maxBuffer: 1e8 },
    );
    if (zipped.status === 0)
      assert.ok(
        zipped.stdout.includes('connecting to') && !zipped.stdout.includes(password),
        'zip',
      );
    else t.diagnostic('unzip is not installed here, so the zip was not opened');
  }
});

test('the note about a value that is not read carries no part of it', async (t) => {
  const last = (n: number) => `Zm9vYmFyU2VjcmV0S2V5TWF0ZXJpYWw5O${n}`;
  const first = 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo+/abc';
  const files = {
    wrapped: `KEY="${first}\n${last(0)}=="\n`,
    before: `KEY="${first}\n${last(1)}=="\nZDIR=$(pwd)\n`,
    pad: `KEY="${first}\n${last(2)}="\nZDIR=$(pwd)\n`,
    single: `KEY='${first}\n${last(3)}=='\nZDIR=$(pwd)\n`,
    array: `KEY=(${last(4)}=x)\nZDIR=$(pwd)\n`,
  };
  const rig = await proofRig(t, { files: { '.gitignore': '.env\n' } });
  for (const [name, text] of Object.entries(files)) put(rig.root, `${name}/.env`, text);
  const r = await proof(rig);
  assert.equal(r.code, 0, r.err);
  for (const text of [r.out, page(rig.root)]) {
    assert.match(text, /before\/\.env: the value of ZDIR is written/);
    for (const n of range(5)) assert.ok(!text.includes(last(n)), last(n));
  }
});

test('a .env value read whole is not named; shell code and words stuck to an unknown reference are', (t) => {
  const named = (line: string, file = '.env') => {
    const root = tempProject(t);
    put(root, file, `${line}\n`);
    return collectSecrets(root).unclear.flatMap((u) => u.names);
  };
  for (const line of [
    "NAME=O'Brien",
    'LIST=["a","b"]',
    'LOG_DIR=C:\\logs\\app',
    'MSG=Hello <b>world</b>',
    'PATH_X="$PWD/bin:$PATH"',
    'U=postgres://app:onlyletters@${H}:${P}/orders',
    "Q='sk_live_$MODE'",
    'V="${HOST}/x-${X:-d}"',
  ])
    assert.deepEqual(named(line), [], line);
  assert.deepEqual(named("NAME=O'Brien", '.envrc'), ['NAME']);
  // A line inside an open quoted value assigns nothing, so nothing of it is named.
  // A variable's own name is not a key-like piece: the note has to say which one to fix.
  const root = tempProject(t);
  put(root, '.env', 'OAUTH2_CLIENT_SECRET=$(cat x)\n');
  assert.ok(!collectSecrets(root).secrets.includes('OAUTH2_CLIENT_SECRET'));
  for (const file of ['.env', '.envrc'])
    assert.deepEqual(named('MULTI="a\nZm9vYmFy=$(x)\nC=\'x\'y\n"', file), ['MULTI'], file);
  for (const line of ['T="onlyletters$SUFFIX"', 'T=myservice-${ENVIRONMENT}', 'T=$(id)', 'T=`id`'])
    assert.deepEqual(named(line), ['T'], line);
});

test('URL passwords, references and the net over every line', () => {
  assert.deepEqual(urlPasswords('a postgres://app:p%40ss@word1@${H}:${P}/x and redis://:pw@h'), [
    'p%40ss@word1',
    'p@ss@word1',
    'pw',
    'pw',
  ]);
  assert.deepEqual(urlPasswords('http://h:80/a@b'), []);
  const known = new Map([
    ['A', 'one'],
    ['B', '${A}-two'],
    ['LOOP', '$LOOP$LOOP'],
    ['BIG', 'x'.repeat(9000)],
  ]);
  assert.equal(fillReferences('$B ${C:-three} $NOPE', known), 'one-two three $NOPE');
  assert.ok(fillReferences('$LOOP', known).length < 1e5);
  assert.equal(fillReferences('$BIG$BIG', known), `${'x'.repeat(9000)}$BIG`);
  const read = readEnv(
    'X="a\n# inside99word\n"\n# outside99word\nY=1 # trailing99word\nZ=us-east-1',
    { services: ['svc-name-1'] },
  );
  assert.ok(read.includes('inside99word') && read.includes('us-east-1'), JSON.stringify(read));
  assert.ok(!read.includes('outside99word') && !read.includes('trailing99word'));
  assert.ok(
    readEnv('T="first #zq99abc123def456\nlast"').includes('#zq99abc123def456'),
    'a " #" inside a quoted value that runs on is no comment',
  );
  for (const t of [
    'export A=1 B="first #zq99abc123def456\nlast"',
    'export "T=first #zq99abc123def456\nlast"',
  ])
    assert.ok(readEnv(t).includes('#zq99abc123def456'), t);
  for (const t of [
    "T=it's # zq97abc123def456",
    'A="x\n" # zq97abc123def456',
    'T=x # say "zq97abc123def456',
  ])
    assert.ok(!readEnv(t).includes('zq97abc123def456'), t);
  // A default is judged by the variable it belongs to, not by the first name on its line.
  for (const t of [
    ': "${DB_PASSWORD:=production}"',
    'DATABASE_URL=db://app:${DB_PASSWORD:-production}@db',
    'LOG_STYLE=x DB_PASSWORD=${DB_PASSWORD:-production}',
  ])
    assert.ok(readEnv(t).includes('production'), t);
  assert.ok(!readEnv(': "${HOST:=localhost}"').includes('localhost'));
  assert.deepEqual(secretParts('u?user=app&password=a%20b;Token="xyz 1,2" sslmode=require'), [
    'a%20b',
    'a b',
    'a%20b',
    'a b',
    'xyz 1,2',
    'xyz 1,2',
    'xyz',
    'xyz',
  ]);
  for (const name of [
    'author',
    'AUTHORS',
    'auth_source',
    'auth-mechanism',
    'authSource',
    'pinned',
    'passive',
    'KEY_BOARD',
    'monkey',
    'signal',
    'design',
  ])
    assert.deepEqual(secretParts(`u?${name}=orders-team {"${name}":"orders-team"}`), [], name);
  assert.ok(secretParts('u?authToken=orders-team').includes('orders-team'));
  assert.deepEqual(linesOf('-----BEGIN KEY-----\\nMIIabcdefgh\\nshort\\n-----END KEY-----'), [
    'MIIabcdefgh',
  ]);
  assert.deepEqual(linesOf('C:\\new\\reports-folder'), []);
  const t0 = Date.now();
  for (const long of [
    `A=${'://a:'.repeat(1 << 17)}`,
    `A=${'x1'.repeat(1 << 19)}`,
    `A=${'$A'.repeat(1 << 17)}`,
    `A=${'${'.repeat(1 << 17)}`,
    `A=${'?key='.repeat(1 << 17)}`,
    `A=${'\\'.repeat(1 << 19)}`,
  ])
    readEnv(long, { shell: true });
  assert.ok(Date.now() - t0 < 5000, `${Date.now() - t0} ms`);
});

// A secret of letters and digits, put into a shell form at random. Seeded: a failure names the seed and repeats.
test('500 generated env files never leave their secret in the page model', () => {
  const FORMS: ((secret: string) => string | [string, string])[] = [
    (s) => `T=${s}`,
    (s) => `export T=${s}`,
    (s) => `T="${s}"`,
    (s) => `export T='${s}'`,
    (s) => `T: ${s}`,
    (s) => `T=${s} # note`,
    (s) => `export "T=${s}"`,
    (s) => `: "\${T:=${s}}"`,
    (s) => `T=\${T:-${s}}`,
    (s) => `T="${s}$SUFFIX"`,
    (s) => `T=${s}$xyz`,
    (s) => `T=$(echo ${s})`,
    (s) => `T=\`echo ${s}\``,
    (s) => `T=(a ${s})`,
    (s) => `if true; then T=${s}; fi`,
    (s) => `A=1 && export T=${s}`,
    (s) => `T=a,${s}`,
    (s) => `T=${s}>/dev/null`,
    (s) => `T='{"k":"${s}"}'`,
    (s) => `T="host=db;pw=${s};"`,
    (s) => `T="first\n${s}\nlast"`,
    (s) => `T=postgres://app:${s}@\${H}:5432/db`,
    (s) => `env T=${s} node x`,
    (s) => `cmd --token=${s}`,
    (s) => `T=$'${s}'`,
    (s) => `echo ${s} | login`,
    // Escaped once and twice, as JSON and JSON inside JSON write it.
    (s) => `T={"k":"x\\n${s}\\n"}`,
    (s) => `T="{\\"id\\":\\"${s}\\"}"`,
    (s) => `T={"a":"{\\\\\\"k\\\\\\":\\\\\\"${s}\\\\\\"}"}`,
    (s) => `T='a\\t${s}\\u0026b'`,
    (s) => `T=x\\\\n${s}\\\\n`,
    // A key over several lines, written with "\n" and with real ones. The app prints one line of it.
    (s) => [
      `K=-----BEGIN PRIVATE KEY-----\\nMIIE+${s}/abcd\\n-----END PRIVATE KEY-----\\n`,
      `MIIE+${s}/abcd`,
    ],
    (s) => [
      `K="-----BEGIN PRIVATE KEY-----\nMIIE/${s}+abcd\n-----END PRIVATE KEY-----"`,
      `MIIE/${s}+abcd`,
    ],
  ];
  const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const started = Date.now();
  for (const seed of range(501, 1)) {
    const states = [seed * 2654435761];
    const next = (n: number) => {
      states.push((must(states.at(-1)) * 48271) % 2147483647);
      return must(states.at(-1)) % n;
    };
    const chars = Array.from({ length: 12 + next(20) }, () => `${LETTERS}0123456789`[next(62)]);
    const at = next(chars.length - 1);
    chars.splice(at, 2, LETTERS[next(52)], String(next(10)));
    const secret = chars.join('');
    const [line, said = secret] = [must(FORMS[next(FORMS.length)])(secret)].flat();
    const text = `NODE_ENV=production\n${line}\nPORT=3000\n`;
    const shell = next(2) === 1;
    const model = { cases: [{ happened: `it said ${said}.`, saw: { [said]: said } }] };
    const shown = JSON.stringify(makeRedactor(readEnv(text, { shell })).deep(model));
    assert.ok(
      !shown.includes(said),
      `seed ${seed}, ${shell ? '.envrc' : '.env'}: ${JSON.stringify(text)}`,
    );
  }
  assert.ok(Date.now() - started < 5000, `${Date.now() - started} ms`);
});

// Round 5: fake provider values, built from parts so that no scanner takes them for real ones.
const fake = (seed: string, n: number, as: BinaryToTextEncoding = 'base64') =>
  createHash('sha512').update(seed).digest(as).slice(0, n);
const BODY = Array.from({ length: 6 }, (_, i) => fake(`line${i}`, 64));
const PEM = [
  '-----BEGIN PRIVATE KEY-----',
  ...BODY,
  fake('last', 20),
  '-----END PRIVATE KEY-----',
  '',
].join('\n');
const ESCAPED_PEM = PEM.replaceAll('\n', '\\n');
const KEY_ID = fake('id', 40, 'hex');
const ACCOUNT = JSON.stringify({
  type: 'service_account',
  private_key_id: KEY_ID,
  private_key: PEM,
  client_email: 'bot@shop-1.iam.example.com',
});
const WORD = 'correcthorse';
const SYMBOLS = 'Tr!ck-Horse*Zz';

test('keys, provider values and passwords in a part of a value are hidden however they are printed', (t) => {
  type Said = [string, [string, string[]][]];
  const whole = (v: string): Said => [v, [[v, [v]]]];
  const login = (value: string, password: string): Said => [
    value,
    [[`login ${password} failed`, [password]]],
  ];
  const cases: Readonly<Record<string, Said>> = {
    stripe: whole(`sk_${'live'}_${fake('stripe', 24, 'hex')}`),
    github: whole(`gh${'p'}_${fake('github', 36, 'hex')}`),
    slack: whole(`xo${'xb'}-123456789012-${fake('slack', 24, 'hex')}`),
    sendgrid: whole(`S${'G'}.${fake('sg1', 22, 'hex')}.${fake('sg2', 43, 'hex')}`),
    aws: whole(`wJalrXUtnFEMI/K7MDENG/${'bPxRfiCY'}EXAMPLEKEY`),
    jwt: whole(
      ['{"alg":"HS256"}', '{"sub":"1234"}', fake('jwt', 32, 'hex')]
        .map((x) => Buffer.from(x).toString('base64url'))
        .join('.'),
    ),
    pem: [
      ESCAPED_PEM,
      [
        [PEM, BODY],
        [ESCAPED_PEM, BODY],
      ],
    ],
    account: [
      ACCOUNT,
      [
        [ACCOUNT, BODY],
        [PEM, BODY],
        [`key ${KEY_ID} loaded`, [KEY_ID]],
      ],
    ],
    escapedId: [
      `{\\"private_key_id\\":\\"${KEY_ID}\\",\\"type\\":\\"x\\"}`,
      [[`key ${KEY_ID} loaded`, [KEY_ID]]],
    ],
    mssql: login(`Server=tcp:db,1433;User ID=sa;Password=${SYMBOLS};Encrypt=True;`, SYMBOLS),
    sqlserver: login(`sqlserver://db:1433;database=x;user=sa;password=${WORD};encrypt=true`, WORD),
    jdbc: login(`jdbc:postgresql://db/x?user=app&password=${WORD}`, WORD),
    encoded: login(
      `jdbc:postgresql://db/x?user=app&password=${encodeURIComponent(`${WORD}/&x`)}`,
      `${WORD}/&x`,
    ),
    json: login(`{"password":"${WORD}"}`, WORD),
    jsonSpaced: login(`{"user": "app", "api_key" : "${WORD}"}`, WORD),
    jsonNested: login(`{\\"db\\":{\\"password\\":\\"${WORD}\\"}}`, WORD),
    jsonQuote: login(`{"password":"${WORD}\\"x"}`, `${WORD}"x`),
    spaced: login(`host=db password=${WORD} dbname=x`, WORD),
    quoted: login(`host=db password="${WORD}" dbname=x`, WORD),
  };
  const forms: Readonly<Record<string, (value: string) => string>> = {
    bare: (v) => `T=${v}`,
    double: (v) => `T="${/(?<!\\)"/.test(v) ? v.replace(/\\/g, '\\\\').replace(/"/g, '\\"') : v}"`,
    single: (v) => `export T='${v}'`,
    fallback: (v) => `T=\${T:-${v}}`,
    colon: (v) => `T: ${v}`,
  };
  for (const file of ['.env', '.envrc']) {
    for (const [name, [value, printed]] of Object.entries(cases)) {
      for (const [form, written] of Object.entries(forms)) {
        // A shell does not take these: an unquoted space, ";" or "&", and a "}" inside a default.
        if (file === '.envrc' && ['bare', 'colon'].includes(form) && /[;&{ "]/.test(value))
          continue;
        if (form === 'fallback' && /[{}]/.test(value)) continue;
        const root = tempProject(t);
        put(root, file, `NODE_ENV=production\n${written(value)}\nPORT=3000\n`);
        const hide = makeRedactor(collectSecrets(root).secrets);
        for (const [i, [said, parts]] of printed.entries()) {
          const shown = hide.text(said);
          assert.equal(
            parts.filter((part: string) => shown.includes(part)).length,
            0,
            `${file} ${name} ${form}, printed form ${i}`,
          );
        }
      }
    }
  }
});

test('a part whose value is put together from a reference is hidden as it reads once filled in', (t) => {
  for (const file of ['.env', '.envrc']) {
    const root = tempProject(t);
    put(root, file, `X=horse\nDB="jdbc:postgresql://db/x?user=app&password=correct\${X}"\n`);
    assert.equal(
      makeRedactor(collectSecrets(root).secrets).text(`login ${WORD} failed`),
      'login <redacted> failed',
      file,
    );
  }
});

test('a line that ends with the start of a secret is hidden from 8 characters on', () => {
  const hide = makeRedactor(['orders-v2-images']).text;
  assert.equal(hide('GET /orders'), 'GET /orders');
  assert.equal(hide('bucket orders-'), 'bucket orders-');
  assert.equal(hide('bucket orders-v'), 'bucket <redacted>');
  // Nothing cuts a scenario's own words, and an ordinary address at the end of a text is no cut-off secret.
  const other = makeRedactor(
    ['orders-v2-images', 'http://localhost:3000/auth/callback', 'http://api:3000/auth/callback'],
    ['api'],
  );
  assert.equal(other.whole('bucket orders-v'), 'bucket orders-v');
  for (const said of ['Open http://localhost:3000', 'Open http://api:3000'])
    assert.equal(other.text(said), said);
});

test('a flag names its part, and "pw" is a word for password', () => {
  const flagged: [string, boolean?][] = [
    [`JAVA_OPTS=-Djavax.net.ssl.trustStorePassword=${WORD}`],
    [`JAVA_OPTS="-Xmx512m -Dspring.datasource.password=${WORD}"`],
    [`export JAVA_OPTS="-Dspring.datasource.password=${WORD} -Xmx512m"`, true],
    [`REDIS_ARGS=--requirepass=${WORD}`],
    [`export REDIS_ARGS="--requirepass=${WORD}"`, true],
    [`export MYSQL_ARGS="-u root --password ${WORD}"`, true],
    [`ARGS=-password '${WORD}' -v`],
    [`L="cn=admin;bindpw=${WORD}"`],
    [`D=host=db;pw=${WORD}`],
    [`D="x=1 db_pw=${WORD}"`],
    [`JAVA_OPTS="-Djwt.secret.value=${WORD} -Xmx1g"`],
    [`J={"app.jwt.secret.current":"${WORD}"}`],
    [`Q=http://h/?api.key.prod.v2=${WORD}`],
    [`Q=http://h/?apikeyv2=${WORD}`],
    [`D="Server=db;Password = ${WORD};"`],
    [`J={"keys":["first","${WORD}"]}`],
  ];
  for (const [line, shell = false] of flagged)
    assert.equal(
      makeRedactor(readEnv(line, { shell })).text(`login ${WORD} failed`),
      'login <redacted> failed',
      line,
    );
});

test('a very long dotted name is read quickly, and a key with spaces for line ends is hidden to its last line', () => {
  const started = Date.now();
  for (const part of ['.1', '.value'])
    readEnv(`A=a${part.repeat(Math.floor((250 * 1024) / part.length))}.x=1`);
  assert.ok(Date.now() - started < 5000, `${Date.now() - started} ms`);
  const key = `-----BEGIN PRIVATE KEY-----  ${'Ab1'.repeat(20)}  QuiteOnlyLetters  -----END PRIVATE KEY-----`;
  assert.equal(
    makeRedactor(readEnv(`K="${key}"`).flatMap(linesOf)).text('x QuiteOnlyLetters y'),
    'x <redacted> y',
  );
});

test('pin, key, token and pw count at the start or end of a word of a name, not inside another word', () => {
  const secret = [
    'apiKey',
    'API_KEYS',
    'accessToken',
    'PINCODE',
    'userPin',
    'pin_code',
    'APIKEY',
    'GHTOKEN',
    'ACCESSKEYID',
    'keystore',
    'token2',
    'pw',
    'bindpw',
    'db_pw',
    'PWFILE',
    'spring.api-key',
    'apikeyprod',
    'keyring',
    'keyPhrase',
  ];
  for (const name of secret) assert.ok(!ordinary(name, 'production'), name);
  for (const name of [
    'shipping',
    'SHIPPING_MODE',
    'mapping',
    'typing',
    'keyspace',
    'tokenizer',
    'ping',
    'KEYCLOAK_MODE',
    'isTyping',
  ])
    assert.ok(ordinary(name, 'production'), name);
});

test('a cookie sent back as a list is collected', (t) => {
  const { secrets } = collectSecrets(tempProject(t), {
    scenarios: [{ headers: { 'set-cookie': ['sid=abcdef123456; Path=/'] } }],
  });
  assert.ok(secrets.includes('abcdef123456'), JSON.stringify(secrets));
});

test('a compare that ran only some scenarios is reported as not complete, with the ones that did not run', async (t) => {
  const rig = await proofRig(t, {
    scope: '',
    scenarios: { health: ask('/health', 'A.'), other: ask('/other', 'B.') },
  });
  assert.equal((await rig.bench.cliAsync(rig.root, 'sim', 'compare', 'health')).code, 0);
  const r = await proof(rig, '--no-run');
  assert.match(r.out, /verdict: INCOMPLETE\. 1 of 2 cases passed\.\ndid not run: other/);
  const html = page(rig.root);
  assert.ok(
    !html.includes('PASSED') &&
      html.includes('<strong>NOT COMPLETE</strong>') &&
      html.includes('<title>Not complete'),
  );
  assert.ok(html.includes('Did not run: other.') && html.includes('1 passed, 0 failed, 1 not run'));
});

test('the gate judges the proof again after the checks, so a check that rewrites code does not pass', async (t) => {
  const rig = await proofRig(t, {
    approve: false,
    files: {
      'gen.mjs':
        "import { writeFileSync } from 'node:fs';\nwriteFileSync('src/a.js', `by a check ${Date.now()}\\n`);\n",
    },
  });
  approveWith(rig, { checks: ['node gen.mjs'] });
  assert.equal((await proof(rig)).code, 0);
  put(rig.root, '.phaseproof/reviews/phase-01-code.md', PASS);
  const r = rig.bench.cli(rig.root, 'gate', '01');
  assert.equal(r.code, 1, r.out);
  assert.match(
    r.err,
    /code changed after the proof run.*A check changed the code while the gate ran/s,
  );
  assert.ok(!existsSync(join(rig.root, '.phaseproof/gates/phase-01.json')));
});

for (const [kind, file] of [
  ['a tracked file', 'src/a.js'],
  ['an untracked file git does not ignore', 'src/made.js'],
]) {
  for (const required of [false, true]) {
    test(`a check that writes ${kind} differently on every run ${required ? 'is refused where proof is required' : 'passes the gate of a phase without proof'}`, async (t) => {
      const gen = `import { writeFileSync } from 'node:fs';\nwriteFileSync('${file}', \`by a check \${performance.now()} \${process.pid}\\n\`);\n`;
      const rig = await proofRig(t, {
        ...(required ? {} : { scope: '' }),
        approve: false,
        files: { 'gen.mjs': gen },
      });
      approveWith(rig, { checks: ['node gen.mjs'] });
      // The file is there when the review is saved, so the comparison has something to find changed.
      assert.equal(rig.bench.cli(rig.root, 'check').code, 0);
      if (required) assert.equal((await proof(rig)).code, 0);
      assert.ok(
        recordReview(rig.root, put(rig.root, '.phaseproof/reviews/phase-01-code.md', PASS)),
      );
      const r = rig.bench.cli(rig.root, 'gate', '01');
      assert.equal(r.code, required ? 1 : 0, r.err + r.out);
      if (required)
        assert.match(
          r.err,
          /code changed after the proof run.*git has to ignore what it writes \(and stop tracking it if it is tracked\), or the check has to stop writing it/s,
        );
      assert.equal(existsSync(join(rig.root, '.phaseproof/gates/phase-01.json')), !required);
    });
  }
}

const SECRET = 'abc123def456ghi789';
type Wrapped = (step: { readonly says: string }) => Readonly<Record<string, unknown>>;
const WAYS: [string, Wrapped][] = [
  ['an error line', (step) => step],
  ['the last error of a wait', ({ says, ...poll }) => ({ kind: 'wait', says, within: 1, poll })],
];
for (const [where, run] of WAYS) {
  test(`a secret cut by the length limit of ${where} leaves no part behind`, async (t) => {
    const step = {
      kind: 'run',
      says: 'Run it.',
      service: 'app',
      argv: ['node', 'x.mjs'],
      expect: { exit: 0 },
    };
    const rig = await envProject(t, `PARTNER_CODE=${SECRET}\n`, {
      scenarios: { job: scenario([run(step)]) },
    });
    const failed = { status: 3, stdout: '', stderr: `boom ${'x'.repeat(185)} ${SECRET} refused` };
    const bench = benchOf((args) => (args.includes('x.mjs') ? failed : rig.fn(args)));
    const r = await proof({ ...rig, bench });
    assert.ok(!r.out.includes(SECRET.slice(0, 7)), r.out);
    assert.ok(!page(rig.root).includes(SECRET.slice(0, 7)));
  });
}

test('the other cuts of a run hide before they cut', () => {
  const ctx = { hide: makeRedactor([SECRET]).text };
  assert.equal(cutTo(ctx.hide, `aaaa ${SECRET} tail`, 12), 'aaaa <redact');
  assert.equal(cutTo(ctx.hide, 'short', 12), 'short');
  assert.equal(lastChars(ctx.hide, `head ${SECRET} end`, 12), 'edacted> end');
  assert.equal(lastChars(undefined, 'abcdef', 3), 'def');
});

test('.phaseproof/proof is closed to the shell, a file whose name only starts with proof is not', async (t) => {
  const rig = await proofRig(t);
  const allows = (command: string) =>
    decide({ root: rig.root, toolName: 'Bash', toolInput: { command } }).allow;
  for (const command of [
    'ls .phaseproof/proof',
    'rm -r .phaseproof/proof/phase-01',
    'cat .phaseproof\\proof\\phase-01\\index.html',
  ])
    assert.equal(allows(command), false, command);
  for (const command of ['echo .phaseproof/proofreading.md', 'cat .phaseproof/proofs.txt'])
    assert.equal(allows(command), true, command);
});

test('a rename Windows refuses for a moment is tried again, another error is not', (t) => {
  const dir = tempProject(t);
  // A rename that fails its first `times` calls, and the calls made to it.
  const flaky = (code: string, times: number) => {
    const calls: string[] = [];
    const rename = (from: string, to: string) => {
      if (calls.push(from) <= times) {
        const refusal: NodeJS.ErrnoException = new Error(code);
        setField(refusal, 'code', code);
        throw refusal;
      }
      renameSync(from, to);
    };
    return { calls, rename };
  };
  for (const code of ['EPERM', 'EACCES', 'EBUSY']) {
    put(dir, `${code}.a`, 'x');
    const refused = flaky(code, 2);
    renameRetry(join(dir, `${code}.a`), join(dir, `${code}.b`), refused.rename);
    assert.equal(refused.calls.length, 3);
    assert.ok(existsSync(join(dir, `${code}.b`)));
  }
  const missing = flaky('ENOENT', 9);
  assert.throws(() => renameRetry('a', 'b', missing.rename), /ENOENT/);
  assert.equal(missing.calls.length, 1);
  const busy = flaky('EBUSY', 99);
  assert.throws(() => renameRetry('a', 'b', busy.rename), /EBUSY/);
  assert.equal(busy.calls.length, 6);
});

test("the heading is the phase's own title, or the folder name when scope.md has none", async (t) => {
  assert.equal(phaseTitle('# Phase 01 - Log in with a code\n\ntext', 'f'), 'Log in with a code');
  assert.equal(phaseTitle('# Checkout\n', 'f'), 'Checkout');
  assert.equal(phaseTitle('# Phase 01\n', 'phase-01-auth'), 'phase-01-auth');
  assert.equal(phaseTitle('text\n# Later\n', 'phase-01-auth'), 'phase-01-auth');
  const rig = await proofRig(t);
  assert.equal((await proof(rig)).code, 0);
  assert.ok(page(rig.root).includes('<h1>phase-01-auth</h1>'));
  assert.ok(page(rig.root).includes('1 passed, 0 failed</dd>'));
});

// The gaps a mutation of the record code went through.
const run = (change: Partial<RunRecord> = {}) => ({
  record: runRecord({
    fingerprint: { before: 'f', after: 'f' },
    sim: { before: '', after: 's', signed: true },
    ...change,
  }),
  dir: 'd',
});
const compared = (runs: Compared['runs']): Compared => ({
  phase: '01',
  runs,
  results: [],
  problems: [],
  listed: [],
});

test('a run not sealed at its end is not sealed; one that cannot count fails; code that moved during a run has no fingerprint', (t) => {
  const open = run({
    seal: { start: { sealed: true, probe: null }, end: { sealed: false, reasons: [] } },
  });
  assert.equal(sealedFacts([run(), run(), open]).containers, false);
  const root = tempProject(t);
  const written = (last: ReturnType<typeof run>) =>
    writeProof(root, {}, compared([run(), run(), last]));
  assert.equal(written(run({ counts: false })).result, 'fail');
  assert.equal(written(run({ fingerprint: { before: 'f', after: 'g' } })).fingerprint, null);
  assert.deepEqual([written(run()).result, written(run()).fingerprint], ['pass', 'f']);
});

test('a proof run whose seal fails at the end is reported NOT SEALED and does not pass the gate', async (t) => {
  const opened: Record<string, object>[] = [];
  const rig = await proofRig(t, {
    door: (_q, state) => {
      if (state.created === 3) opened.push(first(state.fake.containers).NetworkSettings.Networks);
      for (const networks of opened) setField(networks, 'outside', {});
      return { body: {} };
    },
  });
  const r = await proof(rig);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /NOT SEALED/);
  assert.equal(judgeProof(rig.root, '01').state, 'not sealed');
});

test('proof takes no --online, and the record of an online run is not sealed', async (t) => {
  const rig = await proofRig(t, {
    scope: '',
    manifest: { mocks: { payments: { service: 'app', port: 8080, env: { app: 'PAYMENTS_URL' } } } },
  });
  const refused = await proof(rig, '--online');
  assert.match(refused.err, /usage: phaseproof proof/);
  assert.ok(!recorded(rig));
  const online = await onlineSetup(rig.root, () => {}, {
    terminal: () => true,
    env: { PAYMENTS_URL: 'http://host.docker.internal:4999' },
    confirm: async () => true,
  });
  const made = await runOnce(
    rig.bench.env(rig.root),
    { ref: 'head', images: {}, names: [], online },
    () => {},
  );
  const approval = parseJson(
    readFileSync(join(rig.root, '.phaseproof/approvals/phase-01.json'), 'utf8'),
  );
  writeProof(rig.root, approval, compared([made, made, made]));
  assert.equal(judgeProof(rig.root, '01').state, 'not sealed');
});

test('a phase approved again while the proof runs gets no record', async (t) => {
  const approvals: string[] = [];
  const rig = await proofRig(t, {
    door: (_q, state) => {
      if (state.created === 3 && approvals.length === 0) {
        approvals.push(state.root);
        state.bench.cli(state.root, 'approve', '01');
      }
      return { body: {} };
    },
  });
  const r = await proof(rig);
  assert.ok(approvals.length);
  assert.match(r.err, /approved again while this ran/);
  assert.ok(!recorded(rig));
});

// Every string the project supplied has to reach the model through hide, whatever kind of step or failure it sits in.
test('nothing the project wrote reaches the model unhidden, in any step kind, failure or label', (t) => {
  const P = 'zzplant';
  const root = tempProject(t);
  put(root, 'phases/phase-01-auth/scope.md', `# Phase 01 - ${P}\n\n**Goal:** ${P}\n`);
  put(root, '.phaseproof/state.json', '{"version":1,"phase":"01"}');
  put(
    root,
    '.phaseproof/stack.json',
    JSON.stringify({ entries: [{ kind: 'database', name: P, folder: P }] }),
  );
  put(
    root,
    '.phaseproof/runs/phase-01-check.json',
    JSON.stringify({ results: [{ cmd: P, code: 1, ms: 1, tail: P }] }),
  );
  put(
    root,
    'sim/sim.json',
    JSON.stringify({
      version: 1,
      name: 'demo',
      services: { app: { health: 'healthcheck' } },
      door: { app: 3000 },
      mocks: { [P]: { service: 'app', port: 8080, env: { app: 'X_URL' } } },
    }),
  );
  const o = { [P]: P };
  const says = P;
  const request = {
    kind: 'request',
    says,
    method: 'GET',
    path: `/${P}`,
    headers: o,
    body: o,
    expect: { status: 200, json: o, headers: o },
  };
  const steps = [
    request,
    { kind: 'run', says, service: P, argv: [P], expect: { exit: 0, output: { contains: P } } },
    { kind: 'send', says, service: P, topic: P, message: o },
    { kind: 'receive', says, service: P, topic: P, match: o, within: 1 },
    { kind: 'called', says, api: P, method: 'GET', path: `/${P}`, count: 1, body: o },
    { kind: 'fault', says, action: 'stop', service: P },
    { kind: 'fault', says, action: 'error', api: P, path: `/${P}`, status: 500, json: o },
    { kind: 'realtime', says, path: `/${P}`, send: P, match: o, within: 1, door: P },
    { kind: 'browser', says, test: P, viewport: P },
    {
      kind: 'wait',
      says,
      within: 1,
      poll: { kind: 'request', method: 'GET', path: `/${P}`, expect: { json: o } },
    },
  ];
  const seen = {
    status: 200,
    headers: o,
    json: o,
    text: P,
    output: P,
    exit: 0,
    value: o,
    topic: P,
    api: P,
    count: 1,
    screenshots: [P],
    videos: 1,
  };
  const run = `run-${'a'.repeat(8)}`;
  const cache = `.phaseproof/cache/sim/${run}`;
  const scenarios = [true, false].map((ok, n) => {
    const name = `${P}-${n}`;
    const def = JSON.stringify({
      title: P,
      why: P,
      manual: [P],
      steps: steps.map((s) => ({ ...s, capture: { name: P, pick: o } })),
    });
    put(root, `${cache}/${name}/scenario.json`, def);
    const results = steps.map((s, i) => {
      const text = JSON.stringify({ kind: s.kind, seen, capture: o, ...(ok ? {} : { detail: P }) });
      put(root, `${cache}/${name}/step-${i + 1}.json`, text);
      return {
        label: `step-${i + 1}`,
        n: i + 1,
        kind: s.kind,
        says,
        ok,
        ms: 1,
        hash: sha256(text),
        capture: P,
        ...(ok ? {} : { why: 'status' }),
      };
    });
    return { name, ok, def: sha256(def), steps: results };
  });
  const evidence = scenarios.flatMap(({ name }) => [
    {
      scenario: name,
      kind: 'screenshot',
      step: 'step-9',
      name: P,
      file: `${P}.png`,
      sha256: 'b'.repeat(64),
      verdict: 'changed',
      diff: `${P}-diff.png`,
    },
    {
      scenario: name,
      kind: 'video',
      step: 'step-9',
      name: P,
      file: `${P}.webm`,
      sha256: 'c'.repeat(64),
      large: true,
    },
    {
      scenario: name,
      kind: 'trace',
      step: 'step-9',
      name: P,
      file: `${P}.zip`,
      sha256: 'd'.repeat(64),
    },
  ]);
  const image = { how: 'built here', id: 'sha256:1', ref: P };
  put(
    root,
    `.phaseproof/runs/sim/${run}.json`,
    JSON.stringify({
      run,
      counts: true,
      seal: { start: { sealed: true }, end: { sealed: true } },
      fingerprint: { before: 'f', after: 'f' },
      sim: { after: 's' },
      at: '',
      commit: '',
      scenarios,
      evidence,
      images: { [P]: image },
      used: { [P]: { image: P, id: 'sha256:1' } },
      browser: { mode: 'container', image: P, imageId: 'sha256:2', playwright: '1.65.2' },
    }),
  );
  const marked = (v: unknown) => `⟦${String(v)}⟧`;
  const deep = (v: unknown): unknown =>
    typeof v === 'string'
      ? marked(v)
      : Array.isArray(v)
        ? v.map(deep)
        : v && typeof v === 'object'
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [marked(k), deep(x)]))
          : v;
  const made = buildModel(
    root,
    '01',
    {
      runs: [run, run, run],
      problems: [`${P}-1 did not pass`],
      notRun: [`${P}-2`],
      listed: [`${P}-1`],
    },
    { hide: { text: marked, whole: marked, deep }, fresh: true },
  );
  assert.equal(made.model.cases.length, 2);
  assert.deepEqual(
    made.model.cases.map((c) => c.status === 'failed'),
    [false, true],
  );
  // Marks can sit inside marks, so take out the innermost until none are left.
  const unmarked = (text: string): string => {
    const less = text.replace(/⟦[^⟦⟧]*⟧/g, '');
    return less === text ? text : unmarked(less);
  };
  const bare = unmarked(JSON.stringify(made.model));
  const at = bare.indexOf(P);
  assert.equal(at, -1, bare.slice(Math.max(0, at - 200), at + 60));
});

test('defaults, what is not understood and where the next assignment begins', () => {
  assert.deepEqual(withDefaults('plain ${NAME} $X'), []);
  assert.deepEqual(withDefaults('a${X:-${Y-in}-out}b ${Z}'), ['in', 'in-out', 'ain-outb ${Z}']);
  assert.deepEqual(withDefaults('${X:-never closed'), []);
  for (const text of [
    '$(id)',
    '`id`',
    "$'x'",
    'a\\b',
    'a"b"',
    "a''b",
    '"a"b',
    '"$(id)"',
    'x>y',
    'x<y',
    '"open $(',
  ])
    assert.equal(unclear(text), true, text);
  for (const text of [
    '',
    '$NAME',
    '${NAME}',
    "'$(`\\'",
    '"a\\b>c\'d"',
    '"x" # $(y)',
    'x # `y`',
    'x > y',
    'x;',
    '"x"; y',
  ])
    assert.equal(unclear(text), false, text);
  assert.equal(unclear('a $(x)', 2), false, "what follows the next assignment is that one's");
  const names = (line: string) => [...new Set(parseEnv(line).map(([k]) => k))];
  assert.deepEqual(names('A=1 B=2;C=3&&D=4||E=5 (F=6 {G=7 H="x"I=8'), [
    'A',
    'B',
    'C',
    'D',
    'E',
    'F',
    'G',
    'H',
    'I',
  ]);
  assert.deepEqual(names('A=u?b=1&c=2/d=3+e=4.f=5:g=6 ${h=7}'), ['A']);
  assert.deepEqual(names('  # A=secret-value'), []);
  assert.deepEqual(names('A=1 # B=2'), ['A']);
  assert.deepEqual(names('A="x # y" B=2'), ['A', 'B']);
  const values = (line: string, more?: Parameters<typeof parseEnv>[1]) =>
    parseEnv(line, more).map(([, v]) => v);
  assert.ok(!values('A=1 TITLE=Orders service').includes('Orders'));
  for (const line of [
    'env T=abc123def456 node x',
    'A=1 && env T=abc123def456 node x',
    'case x in x) T=abc123def456 y;; esac',
  ])
    assert.ok(values(line).includes('abc123def456'), line);
});

test('an env file too large to search is named, not passed over in silence', (t) => {
  const root = tempProject(t);
  put(root, '.env', `API_KEY=abcdefgh12345678\n${'#'.repeat(3 * 1024 * 1024)}\n`);
  const found = collectSecrets(root);
  assert.deepEqual(found.unread, ['.env']);
  assert.ok(!found.secrets.includes('abcdefgh12345678'));
});
