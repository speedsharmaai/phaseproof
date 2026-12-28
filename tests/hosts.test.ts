import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as claude from '../src/hosts/claude';
import * as codex from '../src/hosts/codex';
import { respond as pre } from '../src/cli/io/pre-tool';
import { respond as post } from '../src/cli/io/post-tool';
import { judge } from '../src/hosts/io';
import { fieldsOf, type Decision } from '../src/hosts/call';
import { isRecord, setField, textValue } from '../src/kernel';
import { checked, dig, first, listOfKind, mapOfKind, must, reasonOf } from './guards';
import { cleanEnv, jsonOrNull, pickModel, postRanForPatch, trustArgs } from './e2e/codex';
import { cli, gitProject, parsed, put, tempProject } from './helpers';

const RECORDED = new URL('./fixtures/hosts/codex/messages.json', import.meta.url);
const fixtures = checked(
  parsed(readFileSync(RECORDED, 'utf8'), isRecord)['messages'],
  mapOfKind(isRecord),
);

const message = (name: string, root: string, command?: string) => {
  const m = parsed(
    JSON.stringify(must(fixtures[name])).replaceAll('{ROOT}', root.replace(/\\/g, '\\\\')),
    isRecord,
  );
  if (command === undefined) return JSON.stringify(m);
  const input = checked(m['tool_input'], isRecord);
  return JSON.stringify({ ...m, tool_input: { ...input, command } });
};
const patch = (...lines: string[]) => `*** Begin Patch\n${lines.join('\n')}\n*** End Patch`;
const codexPre = (root: string, name: string, text?: string) =>
  pre(message(name, root, text), undefined, 'codex');
const output = (text: string) => checked(parsed(text, isRecord)['hookSpecificOutput'], isRecord);
const denied = (text: string) => (text ? output(text) : null);
const codexRead = (raw: string) => fieldsOf(codex.read(raw));

test('the claude adapter reads each tool into the neutral shape', () => {
  const read = (tool_name: string, tool_input: object, extra = {}) =>
    fieldsOf(
      claude.read(
        JSON.stringify({
          tool_name,
          tool_input,
          tool_use_id: 'id1',
          cwd: '/p',
          hook_event_name: 'PreToolUse',
          ...extra,
        }),
      ),
    );
  assert.deepEqual(read('Write', { file_path: '/p/a.js' })['paths'], ['/p/a.js']);
  assert.deepEqual(read('NotebookEdit', { notebook_path: '/p/n.ipynb' })['paths'], ['/p/n.ipynb']);
  assert.deepEqual(read('Edit', {})['paths'], []);
  const shell = read('Bash', { command: 'ls', run_in_background: true });
  assert.deepEqual(
    [shell['tool'], shell['command'], shell['id'], shell['background']],
    ['shell', 'ls', 'id1', true],
  );
  assert.equal(read('Agent', { subagent_type: 'phaseproof:builder' })['tool'], 'agent');
  assert.equal(read('Task', {})['tool'], 'agent');
  assert.equal(read('Read', {})['tool'], null);
});

test('the claude adapter answers in the shapes Claude Code expects', () => {
  const json = (d: Decision) => parsed(claude.answer(d).text, isRecord);
  const specific = (d: Decision) => output(claude.answer(d).text);
  assert.equal(claude.answer(null).text, '');
  assert.equal(claude.answer(null).code, 0);
  assert.deepEqual(specific({ kind: 'deny', reason: 'no' }), {
    hookEventName: 'PreToolUse',
    permissionDecision: 'deny',
    permissionDecisionReason: 'no',
  });
  assert.equal(specific({ kind: 'context', text: 'note' })['additionalContext'], 'note');
  assert.deepEqual(specific({ kind: 'update', input: { model: 'opus' } })['updatedInput'], {
    model: 'opus',
  });
  assert.deepEqual(json({ kind: 'report', message: 'm', notice: 'n' }), {
    systemMessage: 'n',
    decision: 'block',
    reason: 'm',
  });
  assert.deepEqual(specific({ kind: 'report', message: 'm', notice: 'n', failure: true }), {
    hookEventName: 'PostToolUseFailure',
    additionalContext: 'm',
  });
});

test('judge takes a write to paths or a shell command, and an unreadable patch', (t) => {
  const root = gitProject(t);
  assert.equal(judge({ root, write: [join(root, 'src/a.js')] }).allow, false);
  assert.equal(
    judge({ root, write: [join(root, 'docs/x.md'), join(root, 'README.md')] }).allow,
    true,
  );
  assert.equal(
    judge({ root, write: [join(root, 'docs/x.md'), join(root, 'src/a.js')] }).allow,
    false,
  );
  assert.equal(judge({ root, write: [] }).allow, true);
  assert.equal(judge({ root, command: 'ls' }).allow, true);
  assert.match(
    reasonOf(judge({ root, command: 'cat .phaseproof/approvals/phase-01.json' })),
    /belong to the phaseproof script/,
  );
  assert.match(reasonOf(judge({ root, write: [], unreadable: true })), /plain apply_patch form/);
});

test('patchPaths reads add, update, delete and move lines, and refuses what it cannot read', () => {
  assert.deepEqual(codex.patchPaths(patch('*** Add File: src/a.js', '+x')), ['src/a.js']);
  assert.deepEqual(
    codex.patchPaths(patch('*** Update File: a.js', '*** Move to: docs/a.md', '@@', '-x', '+y')),
    ['a.js', 'docs/a.md'],
  );
  assert.deepEqual(
    codex.patchPaths(patch('*** Delete File: gone.js', '*** Add File: new.js', '+1')),
    ['gone.js', 'new.js'],
  );
  assert.deepEqual(
    codex.patchPaths(patch('*** Update File: a.js', '@@', '-x', '+y', '*** End of File')),
    ['a.js'],
  );
  assert.deepEqual(
    codex.patchPaths(`*** Begin Patch\r\n*** Add File: a.js\r\n+x\r\n*** End Patch\r\n`),
    ['a.js'],
  );
  for (const bad of [
    undefined,
    null,
    5,
    '',
    'hello',
    patch('+nothing'),
    patch('*** Rename File: a'),
    patch('*** Add File: '),
    '*** Add File: a.js\n+x',
  ])
    assert.equal(codex.patchPaths(bad), null, String(bad));
});

test('the codex adapter reads the recorded messages, relative and absolute paths alike', (t) => {
  const root = gitProject(t);
  const rel = codexRead(message('patch-add-relative.pre', root));
  assert.deepEqual(
    [rel['tool'], rel['paths'], rel['unreadable']],
    ['write', [join(root, 'src/a.js')], false],
  );
  assert.deepEqual(codexRead(message('patch-add-absolute.pre', root))['paths'], [
    join(root, 'src/u.js'),
  ]);
  assert.deepEqual(codexRead(message('patch-update-absolute.pre', root))['paths'], [
    join(root, 'src/u.js'),
  ]);
  assert.deepEqual(codexRead(message('patch-move-absolute.pre', root))['paths'], [
    join(root, 'src/u.js'),
    join(root, 'src/m.js'),
  ]);
  assert.deepEqual(codexRead(message('patch-delete-absolute.pre', root))['paths'], [
    join(root, 'src/m.js'),
  ]);
  const shell = codexRead(message('shell-fail.pre', root));
  assert.deepEqual(
    [shell['tool'], shell['command'], shell['id']],
    ['shell', 'echo x > src/b.js; exit 3', 'exec-sh-fail'],
  );
  assert.equal(
    codexRead(JSON.stringify({ tool_name: 'mcp__x__y', tool_input: {}, cwd: root }))['tool'],
    null,
  );
  assert.equal(codexRead(message('patch-add-relative.pre', root, 'nonsense'))['unreadable'], true);
});

test('the codex adapter answers a refusal in the shape Codex honours, and a report as a block', () => {
  assert.deepEqual(output(codex.answer({ kind: 'deny', reason: 'no' }).text), {
    hookEventName: 'PreToolUse',
    permissionDecision: 'deny',
    permissionDecisionReason: 'no',
  });
  assert.deepEqual(
    parsed(codex.answer({ kind: 'report', message: 'm', notice: 'n' }).text, isRecord),
    {
      systemMessage: 'n',
      decision: 'block',
      reason: 'm',
    },
  );
  assert.equal(codex.answer(null).text, '');
});

test('a patch adding src/a.js is refused before approval and allowed after', (t) => {
  const root = gitProject(t);
  const refused = denied(codexPre(root, 'patch-add-relative.pre'));
  assert.equal(dig(refused, 'permissionDecision'), 'deny');
  assert.match(
    textValue(dig(refused, 'permissionDecisionReason')),
    /phaseproof: phase 01 is not approved/,
  );
  assert.match(
    textValue(dig(refused, 'permissionDecisionReason')),
    /the owner runs phaseproof approve 01/,
  );
  assert.match(
    reasonOf(judge({ root, write: [join(root, 'src/a.js')] })),
    /\/phaseproof:approve 01/,
  );
  assert.equal(cli(root, 'approve', '01').code, 0);
  assert.equal(codexPre(root, 'patch-add-relative.pre'), '');
});

test('a patch touching only docs is allowed while code is closed', (t) => {
  const root = gitProject(t);
  assert.equal(
    codexPre(root, 'patch-add-relative.pre', patch('*** Add File: docs/x.md', '+x')),
    '',
  );
  assert.equal(
    codexPre(root, 'patch-add-relative.pre', patch('*** Update File: README.md', '@@', '-a', '+b')),
    '',
  );
});

test('every path of a patch is judged: a move carries code into docs, or a record into .phaseproof', (t) => {
  const root = gitProject(t);
  cli(root, 'approve', '01');
  const move = (from: string, to: string) =>
    patch(`*** Update File: ${from}`, `*** Move to: ${to}`, '@@', '-a', '+a');
  assert.equal(
    codexPre(root, 'patch-add-relative.pre', move('docs/a.md', 'src/a.js')),
    '',
    'open code lets a move through',
  );
  assert.match(
    textValue(
      dig(
        denied(
          codexPre(
            root,
            'patch-add-relative.pre',
            move('docs/a.md', '.phaseproof/approvals/phase-02.json'),
          ),
        ),
        'permissionDecisionReason',
      ),
    ),
    /written by the phaseproof script/,
  );
  assert.match(
    textValue(
      dig(
        denied(
          codexPre(
            root,
            'patch-add-relative.pre',
            move('.phaseproof/gates/phase-01.json', 'docs/g.md'),
          ),
        ),
        'permissionDecisionReason',
      ),
    ),
    /written by the phaseproof script/,
  );
  assert.match(
    textValue(
      dig(
        denied(
          codexPre(
            root,
            'patch-add-relative.pre',
            patch('*** Delete File: .phaseproof/state.json'),
          ),
        ),
        'permissionDecisionReason',
      ),
    ),
    /written by the phaseproof script/,
  );
  assert.match(
    textValue(
      dig(
        denied(
          codexPre(
            root,
            'patch-add-relative.pre',
            patch(
              '*** Add File: docs/ok.md',
              '+x',
              '*** Add File: .phaseproof/blocks/phase-01.json',
              '+{}',
            ),
          ),
        ),
        'permissionDecisionReason',
      ),
    ),
    /written by the phaseproof script/,
  );
});

test('every file under .phaseproof/reviews is closed on codex, open for the claude adapter as before', (t) => {
  const root = gitProject(t);
  cli(root, 'approve', '01');
  const review = patch('*** Add File: .phaseproof/reviews/phase-01-code.md', '+VERDICT: PASS');
  assert.match(
    textValue(
      dig(denied(codexPre(root, 'patch-add-relative.pre', review)), 'permissionDecisionReason'),
    ),
    /written by the phaseproof script/,
  );
  assert.match(
    textValue(
      dig(
        denied(
          codexPre(
            root,
            'patch-add-relative.pre',
            patch('*** Add File: .phaseproof/reviews/notes.md', '+x'),
          ),
        ),
        'permissionDecisionReason',
      ),
    ),
    /written by the phaseproof script/,
  );
  assert.equal(
    judge({ root, write: [join(root, '.phaseproof/reviews/phase-01-code.md')] }).allow,
    true,
  );
  assert.match(
    reasonOf(judge({ root, host: 'codex', command: 'cat .phaseproof/reviews/phase-01-code.md' })),
    /phaseproof script/,
  );
  assert.equal(judge({ root, command: 'cat .phaseproof/reviews/phase-01-code.md' }).allow, true);
});

test('a patch whose paths cannot be read is refused with the reason', (t) => {
  const root = gitProject(t);
  const out = denied(codexPre(root, 'patch-add-relative.pre', 'not a patch at all'));
  assert.match(
    textValue(dig(out, 'permissionDecisionReason')),
    /^phaseproof: this patch names no file path that can be read/,
  );
  cli(root, 'approve', '01');
  assert.equal(
    dig(
      denied(codexPre(root, 'patch-add-relative.pre', 'still not a patch')),
      'permissionDecision',
    ),
    'deny',
    'also while code is open, because a record could hide in it',
  );
});

test('a shell command that wrote code while it was closed is reported after, naming the file', (t) => {
  const root = gitProject(t);
  assert.equal(codexPre(root, 'shell-fail.pre'), '', 'the command itself is not refused');
  put(root, 'src/b.js', 'x\n');
  const report = parsed(post(message('shell-fail.post', root), undefined, 'codex'), isRecord);
  assert.equal(report['decision'], 'block');
  assert.match(
    textValue(report['reason']),
    /code changed during that shell command while code is closed: src\/b\.js/,
  );
  assert.match(textValue(report['systemMessage']), /src\/b\.js/);
  assert.equal(
    post(message('shell-fail.post', root), undefined, 'codex'),
    '',
    'the snapshot is used once',
  );
});

test('a shell command that changed no code is not reported, and an approved phase takes no snapshot', (t) => {
  const root = gitProject(t);
  codexPre(root, 'shell-fail.pre');
  assert.equal(post(message('shell-fail.post', root), undefined, 'codex'), '');
  cli(root, 'approve', '01');
  codexPre(root, 'shell-fail.pre');
  put(root, 'src/b.js', 'x\n');
  assert.equal(post(message('shell-fail.post', root), undefined, 'codex'), '');
});

test('codex finds the project from the message, never from CLAUDE_PROJECT_DIR', (t) => {
  const root = gitProject(t);
  const other = gitProject(t);
  cli(other, 'approve', '01');
  const saved = process.env['CLAUDE_PROJECT_DIR'];
  setField(process.env, 'CLAUDE_PROJECT_DIR', other);
  t.after(() => {
    if (saved === undefined) delete process.env['CLAUDE_PROJECT_DIR'];
    else setField(process.env, 'CLAUDE_PROJECT_DIR', saved);
  });
  assert.equal(dig(denied(codexPre(root, 'patch-add-relative.pre')), 'permissionDecision'), 'deny');
});

test('an unknown host, a broken message and a tool phaseproof does not judge are all let through', (t) => {
  const root = gitProject(t);
  assert.equal(pre(message('patch-add-relative.pre', root), undefined, 'nope'), '');
  assert.equal(pre('{not json', undefined, 'codex'), '');
  assert.equal(
    pre(JSON.stringify({ tool_name: 'mcp__a__b', tool_input: {}, cwd: root }), undefined, 'codex'),
    '',
  );
});

test('nothing is written for a project that has no host installed and uses no provider', (t) => {
  const root = gitProject(t);
  cli(root, 'approve', '01');
  writeFileSync(join(root, 'a.txt'), 'x');
  pre(
    JSON.stringify({
      tool_name: 'Write',
      tool_input: { file_path: join(root, 'src/a.js') },
      cwd: root,
    }),
  );
  assert.ok(!existsSync(join(root, '.phaseproof/approvals/hosts.json')));
  assert.ok(!existsSync(join(root, '.codex')));
});

test('the end-to-end helpers: trust arguments, model choice and a clean environment', () => {
  const hooks = [
    { key: '/p/.codex/hooks.json:pre_tool_use:0:0', currentHash: 'sha256:aa' },
    { key: '/p/.codex/hooks.json:post_tool_use:0:0', currentHash: 'sha256:bb' },
  ];
  const args = trustArgs('/p', hooks);
  assert.deepEqual(args.project, ['-c', 'projects={ "/p" = { trust_level = "trusted" } }']);
  assert.equal(args.hooks[0], '-c');
  assert.equal(
    args.hooks[1],
    'hooks.state={ "/p/.codex/hooks.json:pre_tool_use:0:0" = { trusted_hash = "sha256:aa" }, "/p/.codex/hooks.json:post_tool_use:0:0" = { trusted_hash = "sha256:bb" } }',
  );
  const cache = {
    models: [
      { slug: 'a-hidden', visibility: 'hide' },
      { slug: 'gpt-6-luna', visibility: 'list' },
      { slug: 'big', visibility: 'list' },
    ],
  };
  assert.equal(pickModel(cache, {}), 'gpt-6-luna');
  assert.equal(
    pickModel(
      {
        models: [
          { slug: 'x', visibility: 'list' },
          { slug: 'y', visibility: 'list' },
        ],
      },
      {},
    ),
    'y',
  );
  assert.equal(pickModel(cache, { PHASEPROOF_E2E_MODEL: 'mine' }), 'mine');
  assert.equal(pickModel(null, {}), null);
  assert.deepEqual(cleanEnv({ PATH: '/bin', CLAUDECODE: '1', claude_code_x: '2', HOME: '/h' }), {
    PATH: '/bin',
    HOME: '/h',
  });
});

test('an indented header is still a header: every path is judged, after Add, Delete and Update', (t) => {
  const root = gitProject(t);
  for (const indent of [' ', '  ', '\t', ' \t']) {
    for (const above of [
      ['*** Add File: docs/a.md', '+a'],
      ['*** Delete File: docs/old.md'],
      ['*** Update File: docs/a.md', '@@', '-a', '+b'],
    ]) {
      const text = `*** Begin Patch\n${above.join('\n')}\n${indent}*** Add File: src/a.js\n+a\n*** End Patch`;
      assert.deepEqual(
        codex.patchPaths(text),
        [must(above[0]).replace(/^\*\*\* \w+ File: /, ''), 'src/a.js'],
        JSON.stringify(text),
      );
      assert.equal(
        dig(denied(codexPre(root, 'patch-add-relative.pre', text)), 'permissionDecision'),
        'deny',
        JSON.stringify(text),
      );
    }
  }
  assert.deepEqual(
    codex.patchPaths(
      `  *** Begin Patch\n\t*** Update File: a.js\n\t*** Move to: b.js\n  *** End Patch`,
    ),
    ['a.js', 'b.js'],
  );
});

test('a patch call that changed closed code is reported after, like a shell write', (t) => {
  const root = gitProject(t);
  const docsOnly = patch('*** Add File: docs/ok.md', '+x');
  assert.equal(codexPre(root, 'patch-add-relative.pre', docsOnly), '');
  put(root, 'src/slipped.js', 'x\n');
  const report = parsed(
    post(message('patch-add-relative.post', root, docsOnly), undefined, 'codex'),
    isRecord,
  );
  assert.equal(report['decision'], 'block');
  assert.match(
    textValue(report['reason']),
    /code changed during that patch while code is closed: src\/slipped\.js/,
  );
  assert.match(textValue(report['systemMessage']), /a patch changed src\/slipped\.js/);
  assert.equal(
    post(message('patch-add-relative.post', root, docsOnly), undefined, 'codex'),
    '',
    'the snapshot is used once',
  );
  cli(root, 'approve', '01');
  codexPre(root, 'patch-add-relative.pre', docsOnly);
  put(root, 'src/other.js', 'x\n');
  assert.equal(
    post(message('patch-add-relative.post', root, docsOnly), undefined, 'codex'),
    '',
    'no snapshot once code is open',
  );
});

test('on codex no message names Claude, the Read tool or a slash command', (t) => {
  const root = gitProject(t);
  for (const out of [
    codexPre(root, 'patch-add-relative.pre'),
    codexPre(root, 'shell-fail.pre', undefined),
  ])
    if (out) assert.doesNotMatch(out, /\/phaseproof:|Claude|Read tool/);
  const blocked = denied(
    pre(
      JSON.stringify({
        ...parsed(message('shell-fail.pre', root), isRecord),
        tool_input: { command: 'cat .phaseproof/gates/x' },
      }),
      undefined,
      'codex',
    ),
  );
  assert.doesNotMatch(textValue(dig(blocked, 'permissionDecisionReason')), /Read tool/);
  assert.equal(
    codex.phrase(
      'Ask them to run /phaseproof:allow codex, see /phaseproof:status, Claude was asked to stop',
    ),
    'Ask them to run phaseproof allow codex, see $phaseproof-status, The agent was asked to stop',
  );
  codexPre(root, 'shell-fail.pre');
  put(root, 'src/b.js', 'x\n');
  const report = parsed(post(message('shell-fail.post', root), undefined, 'codex'), isRecord);
  assert.doesNotMatch(textValue(report['systemMessage']), /Claude/);
  assert.match(textValue(report['systemMessage']), /The agent was asked to stop/);
});

test('a context line that starts with *** inside a hunk is content, so an honest approved edit passes', (t) => {
  const root = gitProject(t);
  cli(root, 'approve', '01');
  const honest = patch(
    '*** Update File: src/a.js',
    '@@',
    ' *** NOTE: keep this',
    '-old',
    '+new',
    '  *** another',
  );
  assert.deepEqual(codex.patchPaths(honest), ['src/a.js']);
  assert.equal(codexPre(root, 'patch-add-relative.pre', honest), '');
  const sneaky = patch(
    '*** Update File: src/a.js',
    '@@',
    ' *** Add File: docs/x.md',
    '-old',
    '+new',
  );
  assert.deepEqual(
    codex.patchPaths(sneaky),
    ['src/a.js', 'docs/x.md'],
    'a context line shaped like a header is still judged, which only errs toward refusing',
  );
});

test('the matchers install writes cover the recorded patch and shell messages, before and after', (t) => {
  const root = gitProject(t);
  assert.equal(cli(root, 'install', 'codex').code, 0);
  const written = parsed(readFileSync(join(root, '.codex/hooks.json'), 'utf8'), isRecord);
  const hooks = checked(written['hooks'], mapOfKind(listOfKind(isRecord)));
  const runs = (event: string, name: string) =>
    must(hooks[event]).filter((g) =>
      new RegExp(`^(?:${textValue(g['matcher'])})$`).test(
        textValue(parsed(message(name, root), isRecord)['tool_name']),
      ),
    );
  for (const name of [
    'patch-add-relative',
    'patch-add-absolute',
    'patch-update-absolute',
    'patch-move-absolute',
    'patch-delete-absolute',
  ])
    assert.equal(runs('PreToolUse', `${name}.pre`).length, 1, `${name}.pre`);
  for (const name of ['patch-add-relative.post', 'shell-fail.post'])
    assert.equal(runs('PostToolUse', name).length, 1, name);
  assert.equal(runs('PreToolUse', 'shell-fail.pre').length, 1);
  for (const g of [
    ...runs('PostToolUse', 'patch-add-relative.post'),
    ...runs('PreToolUse', 'patch-add-relative.pre'),
  ])
    assert.match(
      textValue(first(checked(g['hooks'], listOfKind(isRecord)))['command']),
      /--host codex$/,
    );
  const closed =
    runs('PreToolUse', 'patch-add-relative.pre').length &&
    runs('PostToolUse', 'patch-add-relative.post').length;
  assert.ok(closed, 'both hooks run for a patch call');
  const docsOnly = patch('*** Add File: docs/ok.md', '+x');
  assert.equal(codexPre(root, 'patch-add-relative.pre', docsOnly), '');
  put(root, 'src/slipped.js', 'x\n');
  assert.match(
    post(message('patch-add-relative.post', root, docsOnly), undefined, 'codex'),
    /code changed during that patch/,
  );
});

test('the end-to-end check for the post hook reads Codex output in order', () => {
  assert.equal(
    postRanForPatch(
      'hook: PreToolUse\napply patch\npatch: completed\nhook: PostToolUse\nhook: PostToolUse Completed',
    ),
    true,
  );
  assert.equal(postRanForPatch('hook: PostToolUse\napply patch\npatch: completed'), false);
  assert.equal(postRanForPatch('exec\nhook: PostToolUse'), false);
  assert.equal(
    postRanForPatch(
      'hook: PreToolUse\napply patch\npatch: completed\nexec\nhook: PreToolUse\nhook: PostToolUse',
    ),
    false,
    'a later shell call does not count',
  );
  assert.equal(postRanForPatch('hook: PreToolUse\napply patch\npatch: completed\nthe end'), false);
});

test('a header form with an empty path is content, so an honest patch stays readable', (t) => {
  const root = gitProject(t);
  cli(root, 'approve', '01');
  for (const line of [
    ' *** Add File:',
    ' *** Move to:',
    ' *** Delete File:\t',
    '  *** Update File:   ',
  ]) {
    const honest = patch('*** Update File: src/a.js', '@@', line, '-old', '+new');
    assert.deepEqual(codex.patchPaths(honest), ['src/a.js'], JSON.stringify(line));
    assert.equal(codexPre(root, 'patch-add-relative.pre', honest), '', JSON.stringify(line));
  }
  assert.equal(codex.patchPaths(patch('*** Add File:')), null);
});

test('the Unicode spaces Rust trims are trimmed before a header, NEL included', (t) => {
  const root = gitProject(t);
  for (const space of ['\u0085', '\u00a0', '\u2003', '\u3000', '\u2028', '\u0085 \t']) {
    const text = `*** Begin Patch\n*** Add File: docs/a.md\n+a\n${space}*** Add File: src/a.js\n+a\n*** End Patch`;
    assert.deepEqual(codex.patchPaths(text), ['docs/a.md', 'src/a.js'], JSON.stringify(space));
    assert.equal(
      dig(denied(codexPre(root, 'patch-add-relative.pre', text)), 'permissionDecision'),
      'deny',
      JSON.stringify(space),
    );
  }
  assert.deepEqual(
    codex.patchPaths('\u0085*** Begin Patch\n\u0085*** Add File: a.js\n*** End Patch'),
    ['a.js'],
  );
});

test('a JSON file that is missing or damaged reads as null', (t) => {
  const root = tempProject(t);
  assert.deepEqual(jsonOrNull(put(root, 'ok.json', '{"a":1}')), { a: 1 });
  assert.equal(jsonOrNull(put(root, 'bad.json', '{')), null);
  assert.equal(jsonOrNull(join(root, 'none.json')), null);
});
