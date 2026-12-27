// A temporary checkout of the approval's base commit, which the "before" images are built from.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { refuse } from '../../environment/refusal';

const GIT_TIMEOUT_MS = 120_000;

export type Worktree = { readonly tree: string; readonly remove: () => void };

export const addWorktree = (root: string, base: unknown): Worktree => {
  if (typeof base !== 'string') throw new TypeError("the approval's base commit is not text");
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'phaseproof-base-')));
  const tree = join(dir, 'tree');
  const git = (...args: readonly string[]) =>
    spawnSync('git', ['-c', `core.hooksPath=${join(dir, 'no-hooks')}`, ...args], {
      cwd: root,
      encoding: 'utf8',
      timeout: GIT_TIMEOUT_MS,
    });
  const remove = (): void => {
    git('worktree', 'remove', '--force', tree);
    rmSync(dir, { recursive: true, force: true });
    git('worktree', 'prune');
  };
  const added = git('worktree', 'add', '--detach', tree, base);
  if (added.status !== 0) {
    remove();
    const said = (added.stderr || '').trim().split('\n').pop();
    refuse(
      `git could not check out the approval's base commit ${base.slice(0, 12)} into a ` +
        `temporary worktree: ${said}`,
    );
  }
  return { tree, remove };
};
