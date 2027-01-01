// The two scope lines against the files on disk and the commit the phase is compared with.
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { gitEnv } from '../../affected/io';
import { spawnGit } from '../../gate/io';
import { attempt, toForwardSlashes } from '../../kernel';
import { toProjectPath } from '../../kernel/io';
import { SCOPE_LINES, scopeLine } from '../../phase';
import { scopeText } from '../../phase/io';
import { refuse } from '../refusal';
import { planLines, type Disk, type Found, type PlanLines } from '../scope-lines';

const nowAt = (root: string, written: string): Found => {
  const path = toProjectPath(root, written);
  if (path === null) return { path: toForwardSlashes(written), kind: 'missing' };
  const found = attempt(() => statSync(join(root, path)));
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
