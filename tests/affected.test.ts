// Phase 17, from the user's side: who uses what was changed, and what a phase may change.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { respond as hook } from '../src/cli/io/pre-tool';
import { cliAsync, commitAll, git, gitProject, PASS, put, range, tempProject } from './helpers';

type Files = Readonly<Record<string, string>>;

const write = (root: string, files: Files): void => {
  for (const [file, text] of Object.entries(files)) put(root, file, text);
};

const READ = 'src/messages/mark-as-read.js';
const BETA = 'src/vendors/beta.js';

// Every message id is a version 4 UUID, and one file checks that.
const SYSTEM: Files = {
  'src/messages/store.js': `const rows = new Map();
export const saveMessage = (message) => rows.set(message.messageId, message);
export const findMessage = (messageId) => rows.get(messageId);
`,
  [READ]: `import { validate, version } from 'uuid';
import { findMessage } from './store.js';
export const markAsRead = (messageId) => {
  if (!validate(messageId) || version(messageId) !== 4) throw new Error('bad id');
  findMessage(messageId).readAt = Date.now();
};
`,
  'src/vendors/alpha.js': `import { v4 as uuidv4 } from 'uuid';
import { saveMessage } from '../messages/store.js';
export const receiveAlpha = (body) => saveMessage({ messageId: uuidv4(), text: body.text });
`,
  'src/billing/invoice.js': 'export const invoiceTotal = (rows) => rows.length * 100;\n',
  // These only pass the id on, so they belong below the file that checks it.
  'src/admin/audit.js': 'export const auditLine = ({ messageId }) => [messageId];\n',
  'src/admin/export.js': 'export const exportRow = ({ messageId, text }) => [messageId, text];\n',
  'src/messages/broken-links.js': 'export const linkOf = ({ messageId }) => [messageId];\n',
};

// The change: one new file, whose ids are version 5.
const VENDOR: Files = {
  [BETA]: `import { v5 as uuidv5 } from 'uuid';
import { saveMessage } from '../messages/store.js';
const SPACE = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
export const receiveBeta = (body) => saveMessage({ messageId: uuidv5(body.ref, SPACE), text: body.text });
`,
};

// A repository that has never heard of phaseproof. What is in `after` is not committed.
const plainProject = (t: TestContext, before: Files, after: Files): string => {
  const root = tempProject(t);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'commit.gpgsign', 'false');
  write(root, before);
  commitAll(root);
  write(root, after);
  return root;
};

const affected = (root: string, ...args: readonly string[]) => cliAsync(root, 'affected', ...args);

// The files of the list, in its order.
const listed = (out: string): readonly string[] =>
  [...out.matchAll(/^\s*- (?:\[[0-9a-f]{10}\] )?(\S+?):\d+\b/gm)].map((found) => found[1] ?? '');

test('the file that checks the old id format is among the first three, though nobody touched it', async (t) => {
  const root = plainProject(t, SYSTEM, VENDOR);
  const { code, out, err } = await affected(root);
  assert.equal(code, 0, err);
  assert.ok(listed(out).slice(0, 3).includes(READ), out);
  assert.match(out, /mark-as-read\.js:1\b.*\buuid\b/);
  assert.ok(listed(out).includes('src/admin/audit.js'), out);
  assert.equal(listed(out).includes('src/billing/invoice.js'), false);
  assert.match(out, /leads/i, 'says that the list can be wrong');
  assert.match(out, /by name/i, 'says how it was found, so what it can miss');
});

test('the repository is left as it was', async (t) => {
  const root = plainProject(t, SYSTEM, VENDOR);
  const before = git(root, 'status', '--porcelain');
  const { code, err } = await affected(root);
  assert.equal(code, 0, err);
  assert.equal(git(root, 'status', '--porcelain'), before);
  assert.equal(existsSync(join(root, '.phaseproof')), false);
});

test('files that changed themselves, tests and docs are not on the list', async (t) => {
  const uses = 'markAsRead(messageId) with saveMessage and uuid\n';
  const root = plainProject(
    t,
    { ...SYSTEM, 'test/read.test.js': `// ${uses}`, 'docs/read.md': uses },
    { ...VENDOR, 'src/vendors/alpha.js': `${SYSTEM['src/vendors/alpha.js']}// changed\n` },
  );
  const { code, out, err } = await affected(root);
  assert.equal(code, 0, err);
  const files = listed(out);
  assert.ok(files.includes(READ), out);
  for (const file of [BETA, 'src/vendors/alpha.js', 'test/read.test.js', 'docs/read.md']) {
    assert.equal(files.includes(file), false, file);
  }
});

test('a removed name finds the files that still use it', async (t) => {
  const store = SYSTEM['src/messages/store.js'] ?? '';
  const root = plainProject(t, SYSTEM, {
    'src/messages/store.js': store.replace('findMessage', 'getMessage'),
  });
  const { out } = await affected(root);
  assert.equal(listed(out)[0], READ, out);
});

test('a change to a comment alone lists nothing', async (t) => {
  const root = plainProject(t, SYSTEM, {
    'src/messages/store.js': `// saveMessage keeps the messageId.\n${SYSTEM['src/messages/store.js']}`,
  });
  const { code, out, err } = await affected(root);
  assert.equal(code, 0, err);
  assert.deepEqual(listed(out), []);
});

test('a name that is everywhere says nothing, and a long list is cut at ten', async (t) => {
  const many = (folder: string, count: number, name: string): Files =>
    Object.fromEntries(
      range(count).map((at) => [`${folder}/f${at}.js`, `export const x${at} = ${name};\n`]),
    );
  const root = plainProject(
    t,
    { ...many('src/wide', 31, 'everywhere'), ...many('src/rare', 12, 'rarelyUsed') },
    { 'src/new.js': 'export const both = [everywhere, rarelyUsed];\n' },
  );
  const { code, out, err } = await affected(root);
  assert.equal(code, 0, err);
  assert.equal(listed(out).length, 10);
  assert.ok(
    listed(out).every((file) => file.startsWith('src/rare/')),
    out,
  );
  assert.match(out, /\b2 more\b.*--all/);
  assert.equal(listed((await affected(root, '--all')).out).length, 12);
});

test('with no base given, it covers what the branch added since the default branch', async (t) => {
  const root = plainProject(t, SYSTEM, {});
  git(root, 'switch', '-q', '-c', 'work');
  write(root, VENDOR);
  commitAll(root);
  assert.ok(listed((await affected(root)).out).includes(READ));

  git(root, 'switch', '-q', 'main');
  const same = await affected(root);
  assert.equal(same.code, 0, same.err);
  assert.match(same.out, /nothing changed[\s\S]*HEAD~1/i);
});

test('outside a git repository it refuses and says why', async (t) => {
  const root = tempProject(t);
  put(root, 'src/a.js', 'export const a = 1;\n');
  const { code, err } = await affected(root);
  assert.equal(code, 1);
  assert.match(err, /not a git repository/i);
});

test('before the first commit it refuses and says to commit once', async (t) => {
  const root = tempProject(t);
  git(root, 'init', '-q');
  put(root, 'src/a.js', 'export const a = 1;\n');
  const { code, err } = await affected(root);
  assert.equal(code, 1);
  assert.match(err, /no commits? yet[\s\S]*commit once/i);
});

// A planned phase with these lines in its scope, not approved yet.
const plannedPhase = (t: TestContext, lines: string): string => {
  const root = gitProject(t);
  write(root, SYSTEM);
  put(root, 'phases/phase-01-auth/scope.md', `# Phase 01\n\n${lines}\n`);
  commitAll(root);
  return root;
};

const approvedPhase = async (t: TestContext, lines: string): Promise<string> => {
  const root = plannedPhase(t, lines);
  const { code, err } = await cliAsync(root, 'approve', '01');
  assert.equal(code, 0, err);
  return root;
};

const edit = (root: string, file: string): string =>
  hook(
    JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: root,
      tool_name: 'Edit',
      tool_input: { file_path: join(root, file) },
    }),
    '',
  );

const LINKS = 'src/messages/broken-links.js';
const VENDORS_ONLY = `**Touches:** src/vendors/\n\n**Used by:** ${READ} (takes any UUID since last month), ${LINKS} (only passes the id on)`;

test('an edit outside Touches is refused, and says to ask the owner', async (t) => {
  const root = await approvedPhase(t, VENDORS_ONLY);
  assert.doesNotMatch(edit(root, BETA), /deny/);
  const refused = edit(root, READ);
  assert.match(refused, /"deny"/);
  assert.match(refused, /src\/messages\/mark-as-read\.js/);
  assert.match(refused, /Touches/);
  assert.match(refused, /depends on[\s\S]*owner/i);
  assert.match(edit(root, 'package.json'), /"deny"/, 'a new dependency is a decision');
});

test('docs and tests stay open, and so is everything without the line or with "any"', async (t) => {
  const root = await approvedPhase(t, VENDORS_ONLY);
  assert.doesNotMatch(edit(root, 'docs/vendors.md'), /deny/);
  assert.doesNotMatch(edit(root, 'test/beta.test.js'), /deny/);
  assert.doesNotMatch(edit(root, 'test/fixtures/beta.json'), /deny/);
  assert.doesNotMatch(edit(root, 'src/messages/__snapshots__/read.test.js.snap'), /deny/);
  for (const lines of ['**Goal:** ids', '**Touches:** any']) {
    assert.doesNotMatch(edit(await approvedPhase(t, lines), READ), /deny/, lines);
  }
});

test('an empty Touches line is not an open door: the approval refuses it', async (t) => {
  for (const line of ['**Touches:**', '**Touches:** none']) {
    const { code, err } = await cliAsync(plannedPhase(t, line), 'approve', '01');
    assert.equal(code, 1, line);
    assert.match(err, /Touches[\s\S]*\bany\b/, line);
  }
});

test('a dependent file has to be in Touches, or have the reason it can stay', async (t) => {
  const approve = (usedBy: string, touches = 'src/vendors/') =>
    cliAsync(plannedPhase(t, `**Touches:** ${touches}\n\n**Used by:** ${usedBy}`), 'approve', '01');
  const open = await approve(READ);
  assert.equal(open.code, 1);
  assert.match(open.err, /mark-as-read\.js[\s\S]*(Touches|reason)/);
  const missing = await approve('src/messages/gone.js (not used)');
  assert.equal(missing.code, 1);
  assert.match(missing.err, /gone\.js/);
  const reasoned = await approve(`${READ} (takes any UUID since last month)`);
  assert.equal(reasoned.code, 0, reasoned.err);
  assert.match(reasoned.out, /src\/vendors\/[\s\S]*mark-as-read\.js/);
  const covered = await approve(READ, 'src/vendors/, src/messages/mark-as-read.js');
  assert.equal(covered.code, 0, covered.err);
});

const idOf = (out: string, file: string): string => {
  const line = out.split('\n').find((each) => each.includes(`] ${file}`)) ?? '';
  return /\[([0-9a-f]{10})\]/.exec(line)?.[1] ?? `no id for ${file} in: ${out}`;
};

// A review that says `word` about each of these files.
const ruled = (out: string, files: readonly string[], word: string): string =>
  `${PASS}\n## Dependents\n${files.map((file) => `- [${idOf(out, file)}] ${word} - ${file}:4`).join('\n')}\n`;

const review = (root: string, text: string): string =>
  put(root, '.phaseproof/reviews/phase-01-code.md', text);

test('gate: a dependent file the review calls broken refuses it, by name', async (t) => {
  const root = await approvedPhase(t, VENDORS_ONLY);
  write(root, VENDOR);
  const { code, out, err } = await affected(root);
  assert.equal(code, 0, err);
  review(root, ruled(out, [READ], 'broken'));
  const gate = await cliAsync(root, 'gate', '01');
  assert.equal(gate.code, 1);
  assert.match(gate.err, /mark-as-read\.js/);
  assert.doesNotMatch(gate.err, /bound fact/i);
});

test('gate: with every entry ruled on it says nothing, without a ruling it names the file', async (t) => {
  const root = await approvedPhase(t, VENDORS_ONLY);
  write(root, VENDOR);
  const { out } = await affected(root);
  const shown = [...new Set([...listed(out), READ, LINKS])];
  assert.match(out, /\] src\/messages\/broken-links\.js/, 'its name must not read as a ruling');
  review(root, ruled(out, shown, 'holds'));
  const quiet = await cliAsync(root, 'gate', '01');
  assert.equal(quiet.code, 0, quiet.err);
  assert.doesNotMatch(quiet.out, /mark-as-read/);

  const again = await approvedPhase(t, VENDORS_ONLY);
  write(again, VENDOR);
  review(again, PASS);
  const warned = await cliAsync(again, 'gate', '01');
  assert.equal(warned.code, 0, warned.err);
  assert.match(warned.out, /did not rule on[\s\S]*mark-as-read\.js/i);
});

test('gate: it asks for a ruling on what the reviewer was shown, and on nothing else', async (t) => {
  const root = plannedPhase(t, VENDORS_ONLY);
  for (const at of range(14)) {
    put(root, `src/report/r${at}.js`, `export const r${at} = (row) => row.messageId;\n`);
  }
  commitAll(root);
  assert.equal((await cliAsync(root, 'approve', '01')).code, 0);
  write(root, VENDOR);
  const { out } = await affected(root);
  const shown = [...out.matchAll(/\[[0-9a-f]{10}\] (src\/\S+?\.js)\b/g)].map(
    (found) => found[1] ?? '',
  );
  assert.equal(shown.length, 12, 'the two named in the scope, and ten found by name');
  review(root, ruled(out, shown, 'holds'));
  const gate = await cliAsync(root, 'gate', '01');
  assert.equal(gate.code, 0, gate.err);
  assert.doesNotMatch(gate.out, /did not rule on/i);
});

test('gate: a file that a shell command changed outside Touches is named', async (t) => {
  const root = await approvedPhase(t, VENDORS_ONLY);
  write(root, { ...VENDOR, 'src/billing/invoice.js': 'export const invoiceTotal = () => 0;\n' });
  put(root, 'test/beta.test.js', 'export const isTested = true;\n');
  put(root, 'test/fixtures/beta.json', '{}\n');
  put(root, 'docs/vendors.md', '# Vendors\n');
  review(root, PASS);
  const warned = await cliAsync(root, 'gate', '01');
  assert.equal(warned.code, 0, warned.err);
  assert.match(warned.out, /outside[\s\S]*Touches[\s\S]*src\/billing\/invoice\.js/i);
  assert.doesNotMatch(
    warned.out,
    /beta\.test\.js|beta\.json|vendors\.md/,
    'tests and docs are open anyway',
  );

  const again = await approvedPhase(t, VENDORS_ONLY);
  write(again, { ...VENDOR, 'src/billing/invoice.js': 'export const invoiceTotal = () => 0;\n' });
  const { out } = await affected(again);
  review(again, ruled(out, ['src/billing/invoice.js'], 'broken'));
  const refused = await cliAsync(again, 'gate', '01');
  assert.equal(refused.code, 1);
  assert.match(refused.err, /src\/billing\/invoice\.js/);
});

test('gate: a phase with neither line hears nothing about it', async (t) => {
  const root = await approvedPhase(t, '**Goal:** ids');
  write(root, VENDOR);
  review(root, PASS);
  const gate = await cliAsync(root, 'gate', '01');
  assert.equal(gate.code, 0, gate.err);
  assert.doesNotMatch(gate.out, /mark-as-read|Touches|dependent/i);
});
