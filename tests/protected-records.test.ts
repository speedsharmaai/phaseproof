import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkSync, mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { decide } from './gate-calls';
import { approvedProject, cli, put, tempProject } from './helpers';

const write = (root: string, rel: string) =>
  decide({ root, toolName: 'Write', toolInput: { file_path: join(root, rel) } });
const bash = (root: string, command: string) =>
  decide({ root, toolName: 'Bash', toolInput: { command } });

test('.phaseproof records are protected under any spelling the file system folds to it', (t) => {
  const root = approvedProject(t);
  const spellings = [
    '.PhaseProof/approvals/phase-02.json',
    '.PHASEPROOF/state.json',
    '.Phaseproof/gates/phase-01.json',
    '.pha\u017Feproof/gates/phase-01.json',
    '.phaseproof./approvals/phase-01.json',
    '.phaseproof /state.json',
    'PHASEP~1/gates/phase-01.json',
  ];
  for (const rel of spellings) assert.equal(write(root, rel).allow, false, rel);
  assert.equal(write(root, '.phaseproof/reviews/phase-01-code.md').allow, true);
  assert.equal(write(root, '.PhaseProof/reviews/phase-01-code.md').allow, false);
  for (const cmd of [
    'echo {} > .PhaseProof/approvals/phase-01.json',
    'echo {} > .pha\u017Feproof/gates/phase-01.json',
    'echo {} > .phaseproof./gates/phase-01.json',
    'node scripts/PHASEPROOF.mjs approve 01',
  ]) {
    assert.equal(bash(root, cmd).allow, false, cmd);
  }
});

test('an NTFS stream suffix does not hide the .phaseproof folder', (t) => {
  const root = approvedProject(t);
  assert.equal(write(root, '.phaseproof::$INDEX_ALLOCATION/approvals/phase-01.json').allow, false);
});

test(
  'a write through a symlink is judged by where it lands, even if the target does not exist yet',
  { skip: process.platform === 'win32' },
  (t) => {
    const root = tempProject(t);
    cli(root, 'init');
    const outside = tempProject(t);
    put(root, 'docs/real.md', '# x\n');
    mkdirSync(join(root, 'src'), { recursive: true });
    symlinkSync('../src/new.js', join(root, 'docs/notes.md'));
    symlinkSync(join(root, 'src/other.js'), join(outside, 'dl-code'));
    symlinkSync(join(root, '.phaseproof/gates/phase-01.json'), join(outside, 'dl-gate'));
    symlinkSync('../src', join(root, 'docs/srclink'));
    symlinkSync('real.md', join(root, 'docs/alias.md'));
    for (const file of [
      join(root, 'docs/notes.md'),
      join(outside, 'dl-code'),
      join(outside, 'dl-gate'),
      join(root, 'docs/srclink/x.js'),
    ]) {
      assert.equal(
        decide({ root, toolName: 'Write', toolInput: { file_path: file } }).allow,
        false,
        file,
      );
    }
    assert.equal(
      decide({ root, toolName: 'Write', toolInput: { file_path: join(root, 'docs/alias.md') } })
        .allow,
      true,
    );
    assert.equal(
      decide({ root, toolName: 'Write', toolInput: { file_path: join(outside, 'plain.js') } })
        .allow,
      true,
    );
  },
);

test(
  'a .phaseproof record linked to a file outside the project is still refused',
  { skip: process.platform === 'win32' },
  (t) => {
    const root = approvedProject(t);
    const outside = tempProject(t);
    symlinkSync(join(outside, 'g.json'), join(root, '.phaseproof/gates/phase-01.json'));
    assert.equal(write(root, '.phaseproof/gates/phase-01.json').allow, false);
  },
);

test(
  'a doc hard-linked to a code file is judged as code',
  { skip: process.platform === 'win32' },
  (t) => {
    const root = tempProject(t);
    cli(root, 'init');
    put(root, 'src/a.js', '1\n');
    mkdirSync(join(root, 'docs'), { recursive: true });
    linkSync(join(root, 'src/a.js'), join(root, 'docs/notes.md'));
    assert.equal(write(root, 'docs/notes.md').allow, false);
    put(root, 'docs/plain.md', '# x\n');
    assert.equal(write(root, 'docs/plain.md').allow, true);
    linkSync(join(root, 'src/a.js'), join(root, '.phaseproof/reviews/notes.md'));
    assert.equal(write(root, '.phaseproof/reviews/notes.md').allow, false);
  },
);

test('review files must be saved under their exact lower-case name', (t) => {
  const root = approvedProject(t);
  assert.equal(write(root, '.phaseproof/reviews/phase-01-code.md').allow, true);
  assert.equal(write(root, '.phaseproof/reviews/Phase-01-CODE.md').allow, false);
  assert.equal(write(root, '.phaseproof/config.json').allow, true);
});
