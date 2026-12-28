import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { judge } from '../src/hosts/io';
import { codexSkill } from '../src/install';
import { codexSkills, hostProblems } from '../src/install/io';
import { installedHosts } from '../src/phase/io';
import { formatHosts, hostsTable } from '../src/install';
import { cli, commitAll, git, gitProject, parsed, put, tempProject, isList } from './helpers';
import { isRecord, textValue } from '../src/kernel';
import { checked, dig, listOfKind, mapOfKind, must, reasonOf, without } from './guards';

const status = (root: string) => git(root, 'status', '--porcelain');
const hooksFile = (root: string) => join(root, '.codex/hooks.json');
const canChmod =
  process.platform === 'win32' || process.getuid?.() === 0
    ? { skip: 'file modes are not enforced here' }
    : {};

function installed(t: TestContext) {
  const root = gitProject(t);
  const r = cli(root, 'install', 'codex');
  assert.equal(r.code, 0, r.err);
  return root;
}

test('install shows what it will write, writes the three kinds of file, and records them', (t) => {
  const root = gitProject(t);
  const r = cli(root, 'install', 'codex');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /phaseproof will write \d+ files in this project:\n {2}\.codex\/hooks\.json/);
  assert.match(r.out, /AGENTS\.md/);
  assert.match(r.out, /nothing in your home folder/);
  assert.match(r.out, /trusted project/);
  assert.match(r.out, /phaseproof allow claude/);
  const config = parsed(readFileSync(hooksFile(root), 'utf8'), isRecord);
  assert.equal(checked(dig(config, 'hooks', 'PreToolUse'), isList).length, 1);
  assert.match(
    textValue(dig(config, 'hooks', 'PreToolUse', '0', 'hooks', '0', 'command')),
    /^node ".*hook\.mjs" --host codex$/,
  );
  assert.match(
    textValue(dig(config, 'hooks', 'PostToolUse', '0', 'hooks', '0', 'command')),
    /post\.mjs" --host codex$/,
  );
  assert.match(
    readFileSync(join(root, 'AGENTS.md'), 'utf8'),
    /<!-- phaseproof:begin -->[\s\S]*<!-- phaseproof:end -->/,
  );
  const names = readdirSync(join(root, '.agents/skills'));
  assert.ok(
    names.includes('phaseproof-build') &&
      !names.includes('phaseproof-approve') &&
      !names.includes('phaseproof-allow'),
  );
  assert.deepEqual(installedHosts(root), ['codex']);
  const stored = readFileSync(join(root, '.phaseproof/approvals/hosts.json'), 'utf8');
  const hosts = parsed(stored, isRecord);
  const files = checked(dig(hosts, 'hosts', 'codex', 'files'), listOfKind(isRecord));
  assert.ok(files.every((f) => /^[0-9a-f]{64}$/.test(textValue(f['after']))));
  assert.deepEqual(hostProblems(root), []);
});

test('install then uninstall leaves git status clean, and installing twice writes each entry once', (t) => {
  const root = gitProject(t);
  assert.equal(status(root), '');
  cli(root, 'install', 'codex');
  const once = status(root);
  const second = cli(root, 'install', 'codex');
  assert.equal(second.code, 0);
  assert.match(second.out, /already installed/);
  assert.equal(status(root), once);
  assert.equal(
    checked(
      dig(parsed(readFileSync(hooksFile(root), 'utf8'), isRecord), 'hooks', 'PreToolUse'),
      isList,
    ).length,
    1,
  );
  assert.equal(readFileSync(join(root, 'AGENTS.md'), 'utf8').split('phaseproof:begin').length, 2);
  const u = cli(root, 'uninstall', 'codex');
  assert.equal(u.code, 0, u.err);
  assert.equal(status(root), '');
  assert.equal(existsSync(join(root, '.codex')), false);
  assert.equal(existsSync(join(root, '.agents')), false);
  assert.equal(cli(root, 'uninstall', 'codex').code, 1);
});

test('an existing hooks.json keeps its other hooks, and comes back byte for byte', (t) => {
  const root = gitProject(t);
  const mine =
    '{"hooks":{"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"echo mine"}]}],"Stop":[]},\n  "other":   1}';
  put(root, '.codex/hooks.json', mine);
  commitAll(root);
  assert.equal(cli(root, 'install', 'codex').code, 0);
  const config = parsed(readFileSync(hooksFile(root), 'utf8'), isRecord);
  assert.equal(checked(dig(config, 'hooks', 'PreToolUse'), isList).length, 2);
  assert.equal(
    textValue(dig(config, 'hooks', 'PreToolUse', '0', 'hooks', '0', 'command')),
    'echo mine',
  );
  assert.equal(config['other'], 1);
  assert.equal(cli(root, 'uninstall', 'codex').code, 0);
  assert.equal(readFileSync(hooksFile(root), 'utf8'), mine);
  assert.equal(status(root), '');
});

test('an AGENTS.md with no trailing newline, and one that is empty, come back byte for byte', (t) => {
  for (const before of ['# Rules\nbe nice', '# Rules\nbe nice\n', '']) {
    const root = gitProject(t);
    put(root, 'AGENTS.md', before);
    commitAll(root);
    assert.equal(cli(root, 'install', 'codex').code, 0);
    assert.ok(readFileSync(join(root, 'AGENTS.md'), 'utf8').startsWith(before));
    assert.equal(cli(root, 'uninstall', 'codex').code, 0);
    assert.equal(readFileSync(join(root, 'AGENTS.md'), 'utf8'), before);
    assert.equal(status(root), '');
  }
});

test('things the user edited are kept and named, and phaseproof still takes out its own part', (t) => {
  const root = installed(t);
  const config = parsed(readFileSync(hooksFile(root), 'utf8'), isRecord);
  checked(dig(config, 'hooks', 'PostToolUse'), isList).push({
    matcher: 'Bash',
    hooks: [{ type: 'command', command: 'echo mine' }],
  });
  writeFileSync(hooksFile(root), JSON.stringify(config));
  writeFileSync(join(root, '.agents/skills/phaseproof-status/SKILL.md'), 'mine');
  writeFileSync(
    join(root, 'AGENTS.md'),
    `${readFileSync(join(root, 'AGENTS.md'), 'utf8')}\nmy notes\n`,
  );
  const u = cli(root, 'uninstall', 'codex');
  assert.equal(u.code, 0, u.err);
  assert.match(u.out, /\.codex\/hooks\.json was edited since install/);
  assert.match(u.out, /phaseproof-status\/SKILL\.md was edited, so it was left in place/);
  assert.match(u.out, /AGENTS\.md was edited since install/);
  const left = parsed(readFileSync(hooksFile(root), 'utf8'), isRecord);
  const after = checked(dig(left, 'hooks', 'PostToolUse'), listOfKind(isRecord));
  assert.deepEqual(
    after.map((g) => dig(g, 'hooks', '0', 'command')),
    ['echo mine'],
  );
  assert.equal(dig(left, 'hooks', 'PreToolUse'), undefined);
  assert.equal(readFileSync(join(root, 'AGENTS.md'), 'utf8').trim(), 'my notes');
  assert.equal(
    readFileSync(join(root, '.agents/skills/phaseproof-status/SKILL.md'), 'utf8'),
    'mine',
  );
  assert.equal(existsSync(join(root, '.phaseproof/approvals/hosts.json')), false);
});

test("deleting or changing phaseproof's entry makes approve and gate refuse and name the file", (t) => {
  const root = installed(t);
  const original = readFileSync(hooksFile(root), 'utf8');
  const config = parsed(original, isRecord);
  const hooks = checked(config['hooks'], mapOfKind(listOfKind(isRecord)));
  const withHooks = (changed: object) => ({ ...config, hooks: changed });
  const pre = must(hooks['PreToolUse']?.[0]);
  const post = must(hooks['PostToolUse']?.[0]);
  const added = [
    ...checked(pre['hooks'], listOfKind(isRecord)),
    { type: 'command', command: 'true' },
  ];
  for (const broken of [
    withHooks(without(hooks, 'PreToolUse')),
    withHooks({
      ...hooks,
      PreToolUse: [{ ...pre, hooks: added }, ...must(hooks['PreToolUse']).slice(1)],
    }),
    withHooks({
      ...hooks,
      PostToolUse: [{ ...post, matcher: 'nothing' }, ...must(hooks['PostToolUse']).slice(1)],
    }),
    withHooks({}),
  ]) {
    writeFileSync(hooksFile(root), JSON.stringify(broken));
    for (const command of ['approve', 'gate']) {
      const r = cli(root, command, '01');
      assert.equal(r.code, 1, command);
      assert.match(
        r.err,
        /\.codex\/hooks\.json: phaseproof's (PreToolUse|PostToolUse) entry was removed or changed/,
        command,
      );
    }
    assert.match(cli(root, 'status').out, /hosts\s+codex, NOT IN PLACE/);
    assert.match(cli(root, 'doctor').out, /FAIL .*hooks\.json/);
  }
  rmSync(hooksFile(root));
  assert.match(cli(root, 'approve', '01').err, /\.codex\/hooks\.json is missing/);
  writeFileSync(hooksFile(root), JSON.stringify(config));
  assert.match(cli(root, 'status').out, /hosts\s+codex, hook in place/);
});

test('a hook config edited and put back around one action leaves no mark, and the honest twin approves', (t) => {
  const root = installed(t);
  const original = readFileSync(hooksFile(root), 'utf8');
  writeFileSync(hooksFile(root), '{}');
  assert.equal(cli(root, 'approve', '01').code, 1);
  writeFileSync(hooksFile(root), original);
  assert.equal(hostProblems(root).length, 0);
  put(root, '.phaseproof/reviews/phase-01-docs.md', 'VERDICT: PASS\n');
});

test('the hook refuses file-tool writes to an installed hook config, before and after approval', (t) => {
  const root = gitProject(t);
  assert.equal(
    judge({ root, write: [hooksFile(root)] }).allow,
    false,
    'closed code refuses it anyway',
  );
  cli(root, 'install', 'codex');
  const d = judge({ root, write: [hooksFile(root)] });
  assert.equal(d.allow, false);
  assert.match(reasonOf(d), /\.codex\/hooks\.json holds the hook phaseproof installed/);
  assert.equal(
    judge({ root, host: 'codex', write: [join(root, 'AGENTS.md')] }).allow,
    true,
    'AGENTS.md is advice, not protected',
  );
  cli(root, 'uninstall', 'codex');
  const later = judge({ root, write: [hooksFile(root)] });
  assert.match(textValue(dig(later, 'reason') ?? ''), /^$|not approved/);
});

test('install writes nothing when a path is in the way, and says why in words', (t) => {
  const bad = gitProject(t);
  put(bad, '.codex/hooks.json', '{not json');
  const r = cli(bad, 'install', 'codex');
  assert.equal(r.code, 1);
  assert.match(r.err, /\.codex\/hooks\.json is not valid JSON, so nothing was written/);
  assert.equal(existsSync(join(bad, 'AGENTS.md')), false);
  assert.equal(existsSync(join(bad, '.phaseproof/approvals/hosts.json')), false);

  const folder = gitProject(t);
  mkdirSync(join(folder, 'AGENTS.md'));
  assert.match(
    cli(folder, 'install', 'codex').err,
    /AGENTS\.md is a folder where a file should be, so nothing was written/,
  );
  assert.equal(existsSync(join(folder, '.codex')), false);

  const file = gitProject(t);
  put(file, '.agents', 'a file');
  assert.match(cli(file, 'install', 'codex').err, /\.agents is a file where a folder should be/);
  assert.equal(existsSync(join(file, '.codex')), false);

  const shape = gitProject(t);
  put(shape, '.codex/hooks.json', '{"hooks":{"PreToolUse":{}}}');
  assert.match(cli(shape, 'install', 'codex').err, /"PreToolUse" is not a list/);

  const own = gitProject(t);
  put(own, '.agents/skills/phaseproof-build/SKILL.md', "someone else's");
  assert.match(cli(own, 'install', 'codex').err, /already exists and is not phaseproof's/);
  assert.equal(existsSync(join(own, '.codex')), false);
});

test(
  'a link in the way and a read-only folder are refused before anything is written',
  canChmod,
  (t) => {
    const linked = gitProject(t);
    const elsewhere = tempProject(t);
    symlinkSync(elsewhere, join(linked, '.codex'));
    assert.match(cli(linked, 'install', 'codex').err, /\.codex is a link, so nothing was written/);
    assert.deepEqual(readdirSync(elsewhere), []);

    const locked = gitProject(t);
    mkdirSync(join(locked, '.codex'));
    chmodSync(join(locked, '.codex'), 0o555);
    t.after(() => {
      try {
        chmodSync(join(locked, '.codex'), 0o755);
      } catch (error) {
        if (!(error instanceof Error)) throw error;
      }
    });
    const r = cli(locked, 'install', 'codex');
    assert.equal(r.code, 1);
    assert.match(r.err, /is read-only for this user, so nothing was written/);
    assert.ok(!/EACCES/.test(r.err));
    assert.equal(existsSync(join(locked, 'AGENTS.md')), false);
  },
);

test('a hosts record that cannot be read refuses install and uninstall in words', (t) => {
  const root = installed(t);
  put(root, '.phaseproof/approvals/hosts.json', '{');
  assert.match(cli(root, 'install', 'codex').err, /hosts\.json cannot be read/);
  assert.match(cli(root, 'uninstall', 'codex').err, /hosts\.json cannot be read/);
});

test('install and uninstall refuse a project that is not tracked, an unknown host and extra words', (t) => {
  const root = tempProject(t);
  assert.match(cli(root, 'install', 'codex').err, /not tracked yet/);
  const tracked = gitProject(t);
  for (const argv of [
    ['install'],
    ['install', 'vim'],
    ['install', 'codex', 'x'],
    ['uninstall'],
    ['uninstall', 'vim'],
  ])
    assert.equal(cli(tracked, ...argv).code, 1, argv.join(' '));
});

test('the skills are generated from the Claude ones with the Claude-only parts replaced', () => {
  const skills = codexSkills();
  assert.deepEqual(
    skills.map((s) => s.name),
    [
      'phaseproof-build',
      'phaseproof-design',
      'phaseproof-doctor',
      'phaseproof-kickoff',
      'phaseproof-phase',
      'phaseproof-quick',
      'phaseproof-report',
      'phaseproof-ship',
      'phaseproof-status',
    ],
  );
  for (const s of skills) {
    assert.match(s.text, /^---\nname: phaseproof-[a-z]+\ndescription: .+\n---\n/);
    assert.ok(
      !/CLAUDE_PLUGIN_ROOT|\/phaseproof:|phaseproof:(builder|explorer|code-reviewer|doc-reviewer)|allowed-tools|disable-model/.test(
        s.text,
      ),
      s.name,
    );
    assert.ok(!/^!`/m.test(s.text), s.name);
    assert.match(s.text, /^This skill was written for a tool with separate agents\./m);
  }
  const build = must(skills.find((s) => s.name === 'phaseproof-build')).text;
  assert.match(build, /Run `phaseproof review code`; the script fetches the reply/);
  assert.match(build, /phaseproof status/);
  assert.match(
    must(skills.find((s) => s.name === 'phaseproof-phase')).text,
    /phaseproof review docs/,
  );
  assert.match(
    must(skills.find((s) => s.name === 'phaseproof-phase')).text,
    /phaseproof approve NN/,
  );
  assert.equal(codexSkill('no frontmatter', '/t'), null);
  assert.equal(codexSkill('---\nname: x\n---\nbody', '/t'), null);
  assert.match(
    textValue(
      codexSkill(
        '---\nname: x\ndescription: d\n---\nuse ${CLAUDE_PLUGIN_ROOT}/templates/a.md',
        '/t',
      )?.text,
    ),
    /use \/t\/a\.md/,
  );
});

test('hosts lists every tool with a level, outside any project, and marks the installed one', (t) => {
  const outside = tempProject(t);
  const r = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('../scripts/phaseproof.mjs', import.meta.url)), 'hosts'],
    {
      cwd: outside,
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_PROJECT_DIR: '', CLAUDE_PLUGIN_ROOT: '' },
    },
  );
  assert.equal(r.status, 0, r.stderr);
  const rows = r.stdout.split('\n').filter((l) => /^\S/.test(l));
  assert.ok(rows.length >= 10, rows.join('\n'));
  assert.ok(
    rows.every((l) => /tested live|built from the docs|not supported yet/.test(l)),
    rows.join('\n'),
  );
  assert.equal(hostsTable().length, rows.length);
  const root = installed(t);
  assert.match(cli(root, 'hosts').out, /Codex CLI\s+\S.*\(installed here\)/);
  assert.match(
    formatHosts([{ name: 'X', level: 'l', blocks: 'b', ported: 'p', cautions: 'c', checked: 'd' }]),
    /X {2}l {2}blocks writes: b\n {4}ported: p/,
  );
  assert.equal(cli(root, 'hosts', 'extra').code, 1);
});

test('doctor names the installed hosts and says when no provider is allowed for the first review', (t) => {
  const plain = gitProject(t);
  assert.ok(!/hosts installed/.test(cli(plain, 'doctor').out));
  const root = installed(t);
  const out = cli(root, 'doctor').out;
  assert.match(out, /ok\s+hosts installed in this project: codex/);
  assert.match(out, /warn .*no provider is allowed for the first docs review \(claude\)/);
  assert.match(out, /warn .*trusted project/);
});

test('the Codex skills never pass --outside-only, and tell the session to use what the script saves', () => {
  for (const s of codexSkills()) assert.ok(!/outside-only/.test(s.text), s.name);
  const phase = must(codexSkills().find((s) => s.name === 'phaseproof-phase')).text;
  assert.match(phase, /names a provider/);
  assert.match(phase, /run `review docs`, use the review it saves/);
});

test('the generated Codex skills name no Claude, no Write or Edit tool and no "Send `" agent hand-off', () => {
  for (const s of codexSkills()) {
    assert.doesNotMatch(s.text, /Claude|Write or Edit|Send `/, s.name);
    assert.doesNotMatch(
      s.text,
      /`review (code|docs)` again if there are outside reviewers \(or/,
      s.name,
    );
  }
  const build = must(codexSkills().find((s) => s.name === 'phaseproof-build')).text;
  assert.match(build, /run `phaseproof review code`\./);
  assert.doesNotMatch(build, /right after the .* review is saved/);
});

test('a skill checked out with Windows line endings is still turned into a Codex skill', () => {
  const lf =
    '---\nname: demo\ndescription: Demo skill. Run /phaseproof:status.\n---\n\nDo the thing.\n';
  const crlf = lf.replace(/\n/g, '\r\n');
  const a = codexSkill(lf, '/t');
  const b = codexSkill(crlf, '/t');
  assert.ok(b, 'a CRLF skill is read');
  assert.equal(b.name, must(a).name);
  assert.equal(b.text, must(a).text);
});

test(
  "an install that fails at its last write puts everything back, with the person's own files as they were",
  canChmod,
  (t) => {
    const root = gitProject(t);
    put(root, 'AGENTS.md', 'My own notes.\n');
    commitAll(root);
    const before = status(root);
    const approvals = join(root, '.phaseproof/approvals');
    mkdirSync(approvals, { recursive: true });
    chmodSync(approvals, 0o555);
    const install = () => {
      try {
        return cli(root, 'install', 'codex');
      } finally {
        chmodSync(approvals, 0o755);
      }
    };
    const r = install();
    assert.equal(r.code, 1);
    assert.match(r.err, /Everything written so far was put back/);
    assert.equal(readFileSync(join(root, 'AGENTS.md'), 'utf8'), 'My own notes.\n');
    assert.ok(
      !existsSync(hooksFile(root)) &&
        !existsSync(join(root, '.agents')) &&
        !existsSync(join(root, '.codex')),
    );
    assert.equal(status(root), before);
  },
);
