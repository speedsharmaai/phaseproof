import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULTS,
  describeRole,
  differsFromDefaults,
  formatRoles,
  PRESETS,
  resolveRoles,
  roleForAgent,
  ROLES,
  type RoleName,
  type Row,
  signedRoles,
  signedRow,
  weakReviewerNote,
  weakReviewers,
} from '../src/phase';
import { textValue } from '../src/kernel';
import { must } from './guards';

type Section = ReturnType<typeof resolveRoles>;
const rowOf = (section: Section, role: RoleName) => section.table.find((row) => row.role === role);
const keys = (section: Section) => section.problems.map((problem) => problem.key);

test('without a section every role has its default, and nothing is wrong', () => {
  const section = resolveRoles(undefined);
  assert.deepEqual(
    section.table.map((row) => row.role),
    [...ROLES],
  );
  assert.deepEqual(section.problems, []);
  assert.equal(rowOf(section, 'builder')?.source, 'default');
  assert.deepEqual(differsFromDefaults(section.table), []);
});

test('a section, a role or a setting of the wrong shape is named', () => {
  assert.deepEqual(keys(resolveRoles('x')), ['roles']);
  assert.deepEqual(keys(resolveRoles({ ghost: {} })), ['roles.ghost']);
  assert.deepEqual(keys(resolveRoles({ builder: 'x' })), ['roles.builder']);
  assert.deepEqual(keys(resolveRoles({ builder: { model: 'x', effort: 1, more: 1 } })), [
    'roles.builder.more',
    'roles.builder.model',
    'roles.builder.effort',
  ]);
  assert.deepEqual(keys(resolveRoles({ builder: [{}] })), ['roles.builder']);
  assert.deepEqual(keys(resolveRoles({ 'code-reviewer': [] })), ['roles.code-reviewer']);
});

test('a first reviewer may name a provider, and only a reviewer may', () => {
  const entry = { provider: 'mine', model: 'm:1' };
  const good = resolveRoles({ 'doc-reviewer': entry }, ['mine']);
  assert.deepEqual(rowOf(good, 'doc-reviewer')?.first, entry);
  assert.equal(rowOf(good, 'doc-reviewer')?.source, 'config');
  assert.deepEqual(keys(resolveRoles({ builder: entry })), ['roles.builder.provider']);
  const bad = resolveRoles({ 'doc-reviewer': { provider: 'other', model: '!', x: 1 } }, ['mine']);
  assert.deepEqual(keys(bad), [
    'roles.doc-reviewer.x',
    'roles.doc-reviewer.provider',
    'roles.doc-reviewer.model',
  ]);
  assert.equal(must(rowOf(bad, 'doc-reviewer')).first, undefined);
});

test('outside reviewers are the entries after the first, each provider once', () => {
  const section = resolveRoles(
    {
      'code-reviewer': [
        { model: 'sonnet' },
        { provider: 'a', model: 'm', required: true },
        { provider: 'a', model: 'm' },
        'x',
        { provider: 'b', model: 'm', required: 'yes' },
      ],
    },
    ['a', 'b'],
  );
  assert.deepEqual(section.outside, [
    { role: 'code-reviewer', provider: 'a', model: 'm', required: true },
  ]);
  assert.deepEqual(keys(section), [
    'roles.code-reviewer.2.provider',
    'roles.code-reviewer.3',
    'roles.code-reviewer.4.required',
  ]);
  assert.equal(rowOf(section, 'code-reviewer')?.model, 'sonnet');
});

test('signed rows keep the shape their hash was made from', () => {
  const base: Row = { role: 'builder', model: 'opus', effort: 'high', source: 'config' };
  const other = {
    role: 'builder' as const,
    provider: 'a',
    model: 'm',
    required: false,
    settings: 's',
  };
  const first = { provider: 'f', model: 'n', settings: null };
  assert.deepEqual(signedRoles([base]), [['builder', 'opus', 'high']]);
  assert.deepEqual(signedRoles([{ ...base, outside: [other] }]), [
    ['builder', 'opus', 'high', [['a', 'm', false, 's']]],
  ]);
  assert.deepEqual(signedRoles([{ ...base, first }]), [
    ['builder', 'opus', 'high', [], ['f', 'n', null]],
  ]);
});

test('a signed row is read only when its model and effort are known', () => {
  const row = { role: 'builder', model: 'opus', effort: 'high' };
  assert.equal(signedRow({ roles: [row] }, 'builder'), row);
  for (const approval of [null, 'x', {}, { roles: 'x' }, { roles: [{ ...row, model: 'x' }] }]) {
    assert.equal(signedRow(approval, 'builder'), null);
  }
});

test('only the plugin own agents have a role', () => {
  assert.equal(roleForAgent('phaseproof:builder'), 'builder');
  for (const agent of ['phaseproof:ghost', 'builder', undefined]) {
    assert.equal(roleForAgent(agent), null);
  }
});

test('reviewers below the builder are named, one or several', () => {
  const table = resolveRoles({ builder: { model: 'opus' }, 'doc-reviewer': { model: 'haiku' } });
  assert.equal(weakReviewers(table.table).length, 1);
  assert.match(
    textValue(weakReviewerNote(table.table)),
    /doc-reviewer \(haiku\) is on a lower tier/,
  );
  assert.equal(weakReviewerNote(resolveRoles(undefined).table), null);
  assert.equal(describeRole(must(table.table[2])), 'builder opus/medium');
});

test('the table of roles lines up, with outside reviewers under their role', () => {
  const table: Row[] = [
    { role: 'builder', model: 'opus', effort: 'high', source: 'config' },
    {
      role: 'code-reviewer',
      model: 'opus',
      effort: 'high',
      source: 'config',
      first: { provider: 'a', model: 'm' },
      outside: [{ role: 'code-reviewer', provider: 'b', model: 'n', required: true }],
    },
  ];
  assert.deepEqual(formatRoles(table).split('\n'), [
    'role           model  effort   source',
    'builder        opus   high     config',
    'code-reviewer  a m    fetched  config',
    '               + b n, required',
  ]);
  assert.equal(PRESETS.default, DEFAULTS);
});

test("a key inside a reviewer's own that is not a role still counts against that reviewer", () => {
  const chosen = { provider: 'ollama', model: 'm1' };
  const single = resolveRoles({ 'doc-reviewer.x': {}, 'doc-reviewer': chosen }, ['ollama']);
  assert.equal(must(rowOf(single, 'doc-reviewer')).first, undefined);
  assert.equal(rowOf(single, 'doc-reviewer')?.source, 'default');

  const listed = [{ model: 'opus' }, chosen];
  const extra = resolveRoles({ 'doc-reviewer.1.x': {}, 'doc-reviewer': listed }, ['ollama']);
  assert.deepEqual(extra.outside, []);
  assert.deepEqual(keys(extra), ['roles.doc-reviewer.1.x']);
});

test('a provider listed twice for one role is said in these words', () => {
  const chosen = { provider: 'ollama', model: 'm1' };
  const listed = [{ model: 'opus' }, chosen, chosen];
  const [problem] = resolveRoles({ 'code-reviewer': listed }, ['ollama']).problems;
  assert.equal(problem?.message, 'ollama is listed twice for code-reviewer');
});
