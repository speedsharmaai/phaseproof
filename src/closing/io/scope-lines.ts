// The two scope lines against the files on disk and the commit the phase is compared with.
import { realpathSync, statSync } from 'node:fs';
import { relative } from 'node:path';
import { gitEnv } from '../../affected/io';
import { spawnGit } from '../../gate/io';
import { attempt, nfc, readOrDefault, toForwardSlashes } from '../../kernel';
import { toProjectPath, writeTarget } from '../../kernel/io';
import { isLineNotRead, SCOPE_LINES, scopeLine } from '../../phase';
import { scopeText } from '../../phase/io';
import { refuse } from '../refusal';
import type { Disk, Found } from '../scope-entry';
import { planLines, type PlanLines } from '../scope-lines';

const diskPath = (path: string): string => readOrDefault(() => realpathSync.native(path), path);

// Where a write to this name would land, spelled as the disk has it, which is what git lists.
const nowAt = (root: string, written: string): Found => {
  const target = diskPath(writeTarget(root, written));
  const inside = toProjectPath(root, target);
  if (inside === null) {
    const kind = relative(diskPath(root), target) === '' ? 'root' : 'outside';
    return { path: toForwardSlashes(written), kind };
  }
  // Git on macOS lists a name composed, however the disk holds it.
  const path = process.platform === 'darwin' ? nfc(inside) : inside;
  const found = attempt(() => statSync(target));
  if (!found.ok) return { path, kind: 'missing' };
  return { path, kind: found.value.isDirectory() ? 'folder' : 'file' };
};

// The base comes from the earlier approval, a file anyone can edit.
const beforeAt = (root: string, base: unknown, path: string): Found['kind'] => {
  if (typeof base !== 'string' || base.startsWith('-')) return 'missing';
  // Git would follow `..` out of the project when it sits below the top of the repository.
  if (toProjectPath(root, path) === null) return 'missing';
  const asked = spawnGit(root, ['cat-file', '-t', `${base}:./${path}`], { env: gitEnv() });
  const type = asked.status === 0 ? asked.stdout.trim() : '';
  if (type === 'tree') return 'folder';
  return type === 'blob' ? 'file' : 'missing';
};

type Phase = { readonly phase: string; readonly base: unknown };

export const signedLines = (root: string, { phase, base }: Phase): PlanLines & { ok: true } => {
  const scope = scopeText(root, phase);
  const stray = [SCOPE_LINES.touches, SCOPE_LINES.usedBy].find((name) =>
    isLineNotRead(scope, name),
  );
  if (stray) {
    refuse(
      `scope.md has a ${stray} line in a shape that is not read, so approving would leave it out. Write it at the start of its own line as **${stray}:** ..., without a bullet or a space before it`,
    );
  }
  const disk: Disk = {
    now: (written) => nowAt(root, written),
    before: (path) => beforeAt(root, base, path),
  };
  const lines = {
    touches: scopeLine(scope, SCOPE_LINES.touches),
    usedBy: scopeLine(scope, SCOPE_LINES.usedBy),
  };
  const read = planLines(lines, disk);
  return read.ok ? read : refuse(read.reason);
};
