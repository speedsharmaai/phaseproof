// The project approved with 1.0.3, kept as files: what each commit added, then the work not yet committed.
// The approval names commit ids, so the replay has to give the same ids on every machine.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { FIXTURES, listFiles } from './sandbox.mjs';

const RENAMED = { _phaseproof: '.phaseproof', _gitignore: '.gitignore', _gitattributes: '.gitattributes' };
export const COMMITS = ['1', '2', '3'];
export const UNCOMMITTED = '4';

export function overlay(box, step) {
  const from = join(FIXTURES, 'project', step);
  for (const file of listFiles(from)) {
    const to = join(box.project, ...relative(from, file).split(sep).map((part) => RENAMED[part] ?? part));
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, readFileSync(file));
  }
}

export function replay(box) {
  box.initGit();
  const ids = COMMITS.map((step) => {
    overlay(box, step);
    box.commit(`step ${step}`);
    return box.git('rev-parse', 'HEAD');
  });
  overlay(box, UNCOMMITTED);
  return ids;
}

export function storedProject(box) {
  const ids = replay(box);
  const approval = JSON.parse(box.read('.phaseproof/approvals/phase-02.json'));
  assert.equal(approval.base, ids[1], 'the replay gives the commit ids the stored approval names');
}
