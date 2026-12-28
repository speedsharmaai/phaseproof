// The advice for a machine without Claude: what Codex alone gets, and what the guide's block changes.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ppPath } from '../src/phase';
import { readJson, writeJson } from '../src/kernel/io';
import { cli, cliAsync, fakeTool, gitProject, parsed, put } from './helpers';
import { isRecord } from '../src/kernel';
import { checked, listOfKind, mapOfKind, must } from './guards';

const guide = readFileSync(new URL('../docs/guide/other-tools.md', import.meta.url), 'utf8');
const block = () => parsed(must(/```json\r?\n([\s\S]*?)```/.exec(guide)?.[1]), isRecord);
const rolesOf = () => checked(block()['roles'], mapOfKind(listOfKind(isRecord)));

function codexOnly(t: TestContext, config = {}) {
  const tool = fakeTool(t);
  const root = gitProject(t, {
    ...config,
    providers: { codex: { kind: 'command', command: tool.command, input: 'stdin' } },
  });
  put(
    root,
    '.phaseproof/approvals/hosts.json',
    JSON.stringify({ hosts: { codex: { files: [] } } }),
  );
  assert.equal(cli(root, 'allow', 'codex').code, 0);
  return root;
}

test('with the Codex host and only codex allowed, the first review still asks for claude and is refused', async (t) => {
  const root = codexOnly(t);
  const r = await cliAsync(root, 'review', 'docs');
  assert.notEqual(r.code, 0);
  assert.match(r.out + r.err, /claude is not allowed/);
});

test("the guide's roles block names codex for both reviews, and the docs review is fetched from it", async (t) => {
  const root = codexOnly(t);
  writeJson(ppPath(root, 'config.json'), {
    ...checked(readJson(ppPath(root, 'config.json'), {}), isRecord),
    ...block(),
  });
  assert.deepEqual(Object.keys(rolesOf()), ['doc-reviewer', 'code-reviewer']);
  for (const kind of ['docs', 'code'])
    assert.equal(
      must(rolesOf()[kind === 'docs' ? 'doc-reviewer' : 'code-reviewer'])[0]?.['provider'],
      'codex',
    );
  const r = await cliAsync(root, 'review', 'docs');
  assert.equal(r.code, 0, r.err);
  assert.match(
    readFileSync(ppPath(root, 'reviews', 'phase-01-docs.md'), 'utf8'),
    /^<!-- outside review: provider=codex /,
  );
});
