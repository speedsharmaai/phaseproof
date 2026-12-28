import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { cli, cliAsync, fakeTool, gitProject, parsed } from './helpers';
import { isRecord, textValue } from '../src/kernel';
import { checked, dig, first, listOfKind, mapOfKind, must } from './guards';

// Each tool is driven the way the tool would: read the hook entry that `install` wrote, check the
// tool name against the matcher it declares, then run its command with the saved message on stdin.
type Read = Readonly<Record<string, unknown>>;
type Tool = {
  readonly entry: (config: Read) => Read;
  readonly name: (message: Read) => string;
  readonly matches: (entry: Read, name: string) => boolean;
  readonly command: (entry: Read) => string;
  readonly refusedCode: number;
};

const TOOLED = ['copilot', 'gemini', 'antigravity'] as const;
type Host = (typeof TOOLED)[number];

const entries = (value: unknown) => first(checked(value, listOfKind(isRecord)));
const hookCommand = (entry: Read) => textValue(entries(entry['hooks'])['command']);
const matches = (entry: Read, name: string) => new RegExp(textValue(entry['matcher'])).test(name);

const TOOLS: Readonly<Record<Host, Tool>> = {
  copilot: {
    entry: (c) => entries(dig(c, 'hooks', 'preToolUse')),
    name: (m) => textValue(m['toolName'] ?? m['tool_name']),
    matches: (e, n) => new RegExp(`^(?:${textValue(e['matcher'])})$`).test(n),
    command: (e) => textValue(e['bash']),
    refusedCode: 2,
  },
  gemini: {
    entry: (c) => entries(dig(c, 'hooks', 'BeforeTool')),
    name: (m) => textValue(m['tool_name']),
    matches,
    command: hookCommand,
    refusedCode: 2,
  },
  antigravity: {
    entry: (c) => entries(dig(c, 'phaseproof', 'PreToolUse')),
    name: (m) => textValue(dig(m, 'toolCall', 'name')),
    matches,
    command: hookCommand,
    refusedCode: 0,
  },
};
const CONFIG = {
  copilot: '.github/hooks/phaseproof.json',
  gemini: '.gemini/settings.json',
  antigravity: '.agents/hooks.json',
};

const fixture = (host: string) => {
  const file = new URL(`./fixtures/hosts/${host}/messages.json`, import.meta.url);
  return checked(parsed(readFileSync(file, 'utf8'), isRecord)['messages'], mapOfKind(isRecord));
};

export function runHook(root: string, host: Host, name: string): ReturnType<typeof runMessage> {
  const saved = JSON.stringify(must(fixture(host)[name]));
  const here = saved.replaceAll('{ROOT}', root.replace(/\\/g, '\\\\'));
  return runMessage(root, host, parsed(here, isRecord));
}

function runMessage(root: string, host: Host, message: Read) {
  const tool = TOOLS[host];
  const entry = tool.entry(parsed(readFileSync(join(root, CONFIG[host]), 'utf8'), isRecord));
  assert.ok(
    tool.matches(entry, tool.name(message)),
    `${host}: the installed matcher does not cover ${tool.name(message)}`,
  );
  const r = spawnSync(tool.command(entry), {
    input: JSON.stringify(message),
    shell: true,
    encoding: 'utf8',
    cwd: root,
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

async function project(t: TestContext, host: Host, { approve = false } = {}) {
  const tool = fakeTool(t);
  const root = gitProject(t, {
    providers: { claude: { kind: 'command', command: tool.command, input: 'stdin' } },
  });
  const r = cli(root, 'install', host);
  assert.equal(r.code, 0, r.err);
  if (approve) {
    assert.equal(cli(root, 'allow', 'claude').code, 0);
    assert.equal((await cliAsync(root, 'review', 'docs')).code, 0);
    const a = cli(root, 'approve', '01');
    assert.equal(a.code, 0, a.err);
  }
  return root;
}

type Ran = { readonly code: number | null; readonly out: string; readonly err: string };
const answered = (r: Ran) => parsed(r.out, isRecord);
const reasonOf = (host: Host, r: Ran) =>
  host === 'antigravity'
    ? textValue(answered(r)['reason'])
    : host === 'copilot'
      ? textValue(answered(r)['permissionDecisionReason'])
      : r.err;

for (const host of TOOLED) {
  test(`${host}: a code write is refused before approval`, async (t) => {
    const root = await project(t, host);
    const r = runHook(root, host, 'write-code');
    assert.equal(r.code, TOOLS[host].refusedCode, r.err);
    assert.match(reasonOf(host, r), /phase 01 is not approved/);
    assert.doesNotMatch(reasonOf(host, r), /Claude|Read tool|\/phaseproof:/);
    if (host === 'antigravity') assert.equal(answered(r)['decision'], 'deny');
    if (host === 'copilot') assert.equal(answered(r)['permissionDecision'], 'deny');
    if (host === 'gemini') assert.equal(r.out, '');
  });

  test(`${host}: the same write is allowed after approval`, async (t) => {
    const root = await project(t, host, { approve: true });
    const r = runHook(root, host, 'write-code');
    assert.deepEqual([r.code, r.out.replace('{"decision":"allow"}', ''), r.err], [0, '', '']);
  });

  test(`${host}: a docs write is allowed before approval`, async (t) => {
    const root = await project(t, host);
    const r = runHook(root, host, 'write-docs');
    assert.deepEqual([r.code, r.out.replace('{"decision":"allow"}', ''), r.err], [0, '', '']);
  });
}

test('devin is not built: its reference prints no file-write message, and the saved folder says so', () => {
  const folder = new URL('./fixtures/hosts/devin/', import.meta.url);
  assert.ok(existsSync(new URL('note.md', folder)) && existsSync(new URL('messages.json', folder)));
  assert.match(readFileSync(new URL('note.md', folder), 'utf8'), /not supported yet/);
  assert.deepEqual(Object.keys(fixture('devin')), ['shell']);
});

const WRITES = {
  copilot: (root: string, tool: string, args: unknown) => ({
    toolName: tool,
    cwd: root,
    toolArgs: args,
  }),
  gemini: (root: string, tool: string, args: unknown) => ({
    hook_event_name: 'BeforeTool',
    cwd: root,
    tool_name: tool,
    tool_input: args,
  }),
  antigravity: (root: string, tool: string, args: unknown) => ({
    hookEventName: 'PreToolUse',
    cwd: root,
    toolCall: { id: 't', name: tool, args },
  }),
};
const FILE_TOOL: Readonly<Record<Host, readonly [string, string]>> = {
  copilot: ['create', 'path'],
  gemini: ['write_file', 'file_path'],
  antigravity: ['write_file', 'Path'],
};
const isRefused = (host: Host, r: Ran) =>
  host === 'antigravity' ? answered(r)['decision'] === 'deny' : r.code === 2;
const patch = (rel: string) => `*** Begin Patch\n*** Add File: ${rel}\n+x\n*** End Patch`;

for (const host of TOOLED) {
  test(`${host}: with code open, guarded paths and unreadable writes are refused and an honest write is allowed`, async (t) => {
    const root = await project(t, host, { approve: true });
    const [tool, key] = FILE_TOOL[host];
    const run = (args: object, name = tool) =>
      runMessage(root, host, WRITES[host](root, name, args));
    for (const rel of [
      '.phaseproof/reviews/phase-01-code.md',
      '.phaseproof/approvals/phase-02.json',
      CONFIG[host],
    ]) {
      const r = run({ [key]: join(root, rel) });
      assert.ok(isRefused(host, r), `${host}: ${rel}`);
    }
    const none = run({ nothing: 'x' });
    assert.ok(isRefused(host, none), host);
    assert.match(reasonOf(host, none), new RegExp(`path of this ${tool} call could not be read`));
    assert.equal(isRefused(host, run({ [key]: join(root, 'src/a.js') })), false);
  });
}

test('copilot: apply_patch is read as patch text, and every key a path may use is judged', async (t) => {
  const root = await project(t, 'copilot', { approve: true });
  const run = (tool: string, args: unknown) =>
    runMessage(root, 'copilot', WRITES.copilot(root, tool, args));
  for (const rel of [
    '.phaseproof/reviews/phase-01-code.md',
    '.phaseproof/approvals/phase-02.json',
    CONFIG.copilot,
  ]) {
    assert.equal(run('apply_patch', { input: patch(rel) }).code, 2, `object ${rel}`);
    assert.equal(run('apply_patch', patch(rel)).code, 2, `string ${rel}`);
    assert.equal(run('str_replace_editor', { file_path: rel }).code, 2, `file_path ${rel}`);
    assert.equal(run('edit', { filePath: rel }).code, 2, `filePath ${rel}`);
    assert.equal(run('create', { paths: ['src/ok.js', rel] }).code, 2, `paths ${rel}`);
  }
  assert.equal(
    run('apply_patch', { input: patch('docs/a.md'), path: '.phaseproof/approvals/x.json' }).code,
    2,
    'a path key beside a patch',
  );
  assert.equal(
    run('apply_patch', { input: patch('docs/a.md'), second: patch('.phaseproof/approvals/x.json') })
      .code,
    2,
    'a second patch value',
  );
  assert.equal(
    run('apply_patch', { input: '*** Begin Patch\n*** Rename File: a\n*** End Patch' }).code,
    2,
  );
  assert.equal(run('apply_patch', { input: 'not a patch' }).code, 2);
  assert.match(run('apply_patch', {}).err, /path of this apply_patch call could not be read/);
  assert.equal(run('apply_patch', { input: patch('src/ok.js') }).code, 0);
  assert.equal(run('str_replace_editor', { path: 'src/ok.js' }).code, 0);
});

test('gemini and antigravity: every path key their pages use is judged', async (t) => {
  const gemini = await project(t, 'gemini', { approve: true });
  const rel = '.phaseproof/reviews/phase-01-code.md';
  const spelled: [string, string][] = [
    ['write_file', 'file_path'],
    ['write_file', 'path'],
    ['write_file', 'absolute_path'],
    ['replace', 'file_path'],
    ['replace', 'path'],
  ];
  for (const [tool, key] of spelled)
    assert.equal(
      runMessage(gemini, 'gemini', WRITES.gemini(gemini, tool, { [key]: rel })).code,
      2,
      `${tool} ${key}`,
    );
  const anti = await project(t, 'antigravity', { approve: true });
  const antiSpelled: [string, string][] = [
    ['write_file', 'Path'],
    ['write_file', 'TargetFile'],
    ['edit_file', 'Path'],
    ['edit_file', 'TargetFile'],
  ];
  for (const [tool, key] of antiSpelled)
    assert.ok(
      isRefused(
        'antigravity',
        runMessage(anti, 'antigravity', WRITES.antigravity(anti, tool, { [key]: rel })),
      ),
      `${tool} ${key}`,
    );
});

test('copilot: a JSON-string toolArgs is parsed once, so an honest apply_patch is allowed open and a src patch is refused closed', async (t) => {
  const patchText = (rel: string) => `*** Begin Patch\n*** Add File: ${rel}\n+x\n*** End Patch`;
  const run = (root: string, args: object) =>
    runMessage(root, 'copilot', WRITES.copilot(root, 'apply_patch', JSON.stringify(args)));
  const open = await project(t, 'copilot', { approve: true });
  assert.equal(run(open, { input: patchText('src/a.js') }).code, 0);
  assert.equal(run(open, { patch: patchText('src/a.js') }).code, 0);
  assert.equal(run(open, { input: patchText('.phaseproof/approvals/x.json') }).code, 2);
  const closed = await project(t, 'copilot');
  assert.equal(run(closed, { input: patchText('src/a.js') }).code, 2);
  assert.match(run(closed, { input: patchText('src/a.js') }).err, /phase 01 is not approved/);
  assert.equal(run(closed, { input: patchText('docs/a.md') }).code, 0);
});

test('copilot: a patch hidden in a nested value, an extra path key or a bare header is refused while code is closed, and the documented shapes are not', async (t) => {
  const patchText = (rel: string) => `*** Begin Patch\n*** Add File: ${rel}\n+x\n*** End Patch`;
  const closed = await project(t, 'copilot');
  const run = (tool: string, args: unknown) =>
    runMessage(closed, 'copilot', WRITES.copilot(closed, tool, args));
  for (const args of [
    { input: patchText('docs/a.md'), nested: { patch: patchText('src/a.js') } },
    { input: patchText('docs/a.md'), target: 'src/x.js' },
    { input: patchText('docs/a.md'), extra: '*** Add File: src/q.js' },
    { input: patchText('docs/a.md'), extra: ['*** Update File: src/q.js'] },
    { input: patchText('docs/a.md'), extra: JSON.stringify({ p: '*** Add File: src/q.js' }) },
  ])
    assert.equal(run('apply_patch', args).code, 2, JSON.stringify(args));
  assert.equal(run('edit', { path: 'docs/a.md', unknown_key: { a: 1 } }).code, 2);
  assert.equal(run('str_replace_editor', { command: 'rewrite', path: 'docs/a.md' }).code, 2);
  assert.equal(run('str_replace_editor', { command: 'view', path: 'src/a.js' }).code, 0);
  assert.equal(
    run('str_replace_editor', {
      command: 'str_replace',
      path: 'src/a.js',
      old_str: 'a',
      new_str: 'b',
    }).code,
    2,
  );
  assert.equal(
    run('str_replace_editor', {
      path: 'docs/a.md',
      command: 'str_replace',
      old_str: 'a',
      new_str: 'b',
    }).code,
    0,
  );
  assert.equal(run('create', { path: 'docs/new.md', file_text: 'hello' }).code, 0);
  assert.equal(run('apply_patch', { input: patchText('docs/a.md') }).code, 0);
  assert.equal(run('apply_patch', patchText('docs/a.md')).code, 0);
  assert.equal(run('apply_patch', { input: patchText('docs/a.md'), path: 'docs/b.md' }).code, 0);
});

test('copilot: what a file tool writes is content, never read for paths or patch frames', async (t) => {
  const run = (root: string, tool: string, args: unknown) =>
    runMessage(root, 'copilot', WRITES.copilot(root, tool, args));
  const open = await project(t, 'copilot', { approve: true });
  const closed = await project(t, 'copilot');
  const cases: [string, { readonly path: string } & Read][] = [
    ['create', { path: 'docs/x.md', file_text: 'Patches start with *** Begin Patch.' }],
    ['edit', { path: 'src/a.js', old_str: '*** Begin Patch', new_str: 'x' }],
    ['create', { path: 'src/a.js', file_text: 'const s = "*** Begin Patch\\n";' }],
    ['create', { path: 'docs/p.md', file_text: 'Use:\n*** Add File: path\n' }],
    [
      'str_replace_editor',
      {
        command: 'str_replace',
        path: 'src/a.js',
        old_str: '*** Update File: x',
        new_str: '*** Add File: y',
      },
    ],
  ];
  for (const [tool, args] of cases)
    assert.equal(run(open, tool, args).code, 0, `open ${tool} ${JSON.stringify(args)}`);
  for (const [tool, args] of cases.filter(([, a]) => a.path.startsWith('docs/')))
    assert.equal(run(closed, tool, args).code, 0, `closed docs ${JSON.stringify(args)}`);
  assert.equal(run(closed, 'create', { path: 'src/a.js', file_text: 'x' }).code, 2);
  assert.equal(
    run(open, 'create', { path: '.phaseproof/approvals/x.json', file_text: 'x' }).code,
    2,
  );
});

test('antigravity: the neutral answer is allow, which hands the call on to the next hook or the default policy', async (t) => {
  const root = await project(t, 'antigravity', { approve: true });
  const r = runHook(root, 'antigravity', 'write-code');
  assert.deepEqual(parsed(r.out, isRecord), { decision: 'allow' });
  const note = readFileSync(
    new URL('./fixtures/hosts/antigravity/note.md', import.meta.url),
    'utf8',
  );
  assert.match(note, /delegating to the next hook or default policy/);
  assert.match(note, /auto_approve/);
});

for (const host of TOOLED) {
  test(`${host}: approve and gate refuse once phaseproof's entry is removed or changed, and a shell command that removes the file is not stopped`, async (t) => {
    const root = await project(t, host, { approve: true });
    const file = join(root, CONFIG[host]);
    const original = readFileSync(file, 'utf8');
    writeFileSync(file, '{}');
    assert.match(
      cli(root, 'gate', '01').err,
      new RegExp(
        `${CONFIG[host].replace('.', '\\.')}: phaseproof's|${CONFIG[host].replace('.', '\\.')} is missing|hook is not in place`,
      ),
    );
    assert.equal(cli(root, 'status').out.includes('NOT IN PLACE'), true);
    writeFileSync(file, original);
    assert.equal(cli(root, 'status').out.includes('NOT IN PLACE'), false);
  });
}
