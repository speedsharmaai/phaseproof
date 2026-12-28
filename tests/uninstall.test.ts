import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isRecord } from '../src/kernel';
import { checked, dig } from './guards';
import { cli, gitProject, parsed, put } from './helpers';

const COPILOT = '.github/hooks/phaseproof.json';
const CODEX = '.codex/hooks.json';
const RECORD = '.phaseproof/approvals/hosts.json';

const read = (root: string, file: string) => readFileSync(join(root, file), 'utf8');
const json = (root: string, file: string) => parsed(read(root, file), isRecord);
const hostsIn = (root: string) => Object.keys(checked(dig(json(root, RECORD), 'hosts'), isRecord));
const done = (root: string, ...argv: string[]) => {
  const r = cli(root, ...argv);
  assert.equal(r.code, 0, `${argv.join(' ')}: ${r.err}`);
  return r.out;
};
// The same content, spaced another way.
const respace = (root: string, file: string) =>
  writeFileSync(join(root, file), JSON.stringify(json(root, file), null, 7));

test('with two tools installed, taking one out leaves the other in the record and removable', (t) => {
  const orders: [first: string, second: string][] = [
    ['codex', 'gemini'],
    ['gemini', 'codex'],
  ];
  for (const [first, second] of orders) {
    const root = gitProject(t);
    done(root, 'install', 'codex');
    done(root, 'install', 'gemini');
    assert.deepEqual(hostsIn(root), ['codex', 'gemini']);
    done(root, 'uninstall', first);
    assert.deepEqual(hostsIn(root), [second]);
    done(root, 'uninstall', second);
    for (const left of [RECORD, '.codex', '.gemini'])
      assert.equal(existsSync(join(root, left)), false, left);
  }
});

test('a settings file that was only spaced another way since install comes back as the person wrote it', (t) => {
  const root = gitProject(t);
  const mine = '{ "hooks": {"Stop": [{"hooks": []}]},\n   "other": 1 }';
  put(root, CODEX, mine);
  done(root, 'install', 'codex');
  respace(root, CODEX);
  done(root, 'uninstall', 'codex');
  assert.equal(read(root, CODEX), mine);
});

test('a settings file that install made is removed even when it was spaced another way', (t) => {
  const root = gitProject(t);
  done(root, 'install', 'copilot');
  respace(root, COPILOT);
  done(root, 'uninstall', 'copilot');
  assert.equal(existsSync(join(root, COPILOT)), false);
});

test("the version install added stays while the file holds something else, and one of the person's own always does", (t) => {
  const added = gitProject(t);
  done(added, 'install', 'copilot');
  writeFileSync(join(added, COPILOT), JSON.stringify({ ...json(added, COPILOT), mine: true }));
  done(added, 'uninstall', 'copilot');
  assert.deepEqual(json(added, COPILOT), { version: 1, mine: true });

  const own = gitProject(t);
  put(own, COPILOT, '{"version": 1}');
  done(own, 'install', 'copilot');
  respace(own, COPILOT);
  done(own, 'uninstall', 'copilot');
  assert.equal(read(own, COPILOT), '{"version": 1}');
});

test('of two copies of the section in AGENTS.md, the last one is taken out', (t) => {
  const root = gitProject(t);
  put(root, 'AGENTS.md', '# Rules\n');
  done(root, 'install', 'codex');
  const installed = read(root, 'AGENTS.md');
  const copy = installed.slice('# Rules\n'.length);
  writeFileSync(join(root, 'AGENTS.md'), `${installed}between\n${copy}after\n`);
  done(root, 'uninstall', 'codex');
  assert.equal(read(root, 'AGENTS.md'), `${installed}between\nafter\n`);
});

test('settings that can no longer be read are left alone and named, and the rest is still taken out', (t) => {
  for (const text of ['{ broken', 'null', '[]']) {
    const root = gitProject(t);
    done(root, 'install', 'codex');
    writeFileSync(join(root, CODEX), text);
    assert.match(
      done(root, 'uninstall', 'codex'),
      /\.codex\/hooks\.json cannot be read as JSON, so phaseproof's entries were left in place/,
    );
    assert.equal(read(root, CODEX), text);
    for (const left of ['AGENTS.md', '.agents', RECORD])
      assert.equal(existsSync(join(root, left)), false, left);
  }
});
