// Reads what goes into a brief: the instructions, the phase's documents and the diff.
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { closeSync, lstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { readText } from '../../kernel/io';
import { inStateDir } from '../../phase';
import { phaseDir, pluginFile } from '../../phase/io';
import { AGENT_OF, assemble, changedIn, instructionsOf, looksSecret } from '../brief';
import type { Brief, Left, Section } from '../brief';
import { describeFact, factsCovering } from './facts';

const MAX_NEW_FILE = 8 * 1024 * 1024;

const git = (root: string, args: readonly string[]) =>
  spawnSync(
    'git',
    ['--no-optional-locks', '--literal-pathspecs', '-c', 'core.quotePath=false', ...args],
    { cwd: root, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 60000 },
  );

const listed = (result: SpawnSyncReturns<string>): readonly string[] | null =>
  result.status === 0 ? result.stdout.split('\0').filter(Boolean) : null;

const hasNul = (file: string): boolean => {
  const descriptor = openSync(file, 'r');
  try {
    const start = Buffer.alloc(8000);
    return start.subarray(0, readSync(descriptor, start, 0, 8000, 0)).includes(0);
  } finally {
    closeSync(descriptor);
  }
};

const DIFF = ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--relative'];

type Part = Section | Left;

const trackedPart = (root: string, base: string, path: string): Section => {
  const result = git(root, [...DIFF, base, '--', path]);
  if (result.status !== 0) throw new Error(`git could not diff ${path}`);
  return { path, text: result.stdout, isDiff: true };
};

const newPart = (root: string, path: string): Part => {
  const file = join(root, path);
  const found = lstatSync(file);
  if (!found.isFile()) return { path, why: 'not a regular file' };
  if (found.size > MAX_NEW_FILE) {
    throw new Error(
      `${path} is new and ${Math.round(found.size / 1048576)} MB, more than any brief can hold. Commit it, or add it to .gitignore if it is output`,
    );
  }
  if (hasNul(file)) return { path, why: 'binary' };
  return { path, text: `new file ${path}\n${readFileSync(file, 'utf8')}`, isDiff: true };
};

const SECRET = 'looks like a secret';

// The files git tracks and the new ones, each as its diff or as the reason it is left out.
const codeParts = (root: string, base: string): readonly Part[] => {
  const numstat = git(root, [...DIFF, '--numstat', '-z', base, '--', '.']);
  const others = listed(git(root, ['ls-files', '--others', '--exclude-standard', '-z', '--', '.']));
  if (numstat.status !== 0 || !others) {
    throw new Error(`git could not list the changes since ${base.slice(0, 12)}`);
  }
  const tracked = changedIn(numstat.stdout)
    .filter(({ path }) => !inStateDir(path))
    .map(({ path, isBinary }): string | Left => {
      if (looksSecret(path)) return { path, why: SECRET };
      return isBinary ? { path, why: 'binary' } : path;
    });
  // Every path is judged before the first diff is taken.
  const diffs = tracked.map((each) =>
    typeof each === 'string' ? trackedPart(root, base, each) : each,
  );
  const added = others
    .filter((path) => !inStateDir(path))
    .map((path) => (looksSecret(path) ? { path, why: SECRET } : newPart(root, path)));
  return [...diffs, ...added];
};

export type BriefRequest = {
  readonly kind: string;
  readonly phase: string;
  readonly provider: { readonly kind: string };
  readonly base?: unknown;
};

type Gathered = { readonly sections: readonly Section[]; readonly left: readonly Left[] };

const learned = (root: string): Gathered => {
  const text = readText(join(root, 'docs/learnings.md'));
  return { sections: text ? [{ path: 'docs/learnings.md', text }] : [], left: [] };
};

const changed = (root: string, base: unknown): Gathered => {
  if (!base) throw new Error('phase has no approval base to take the diff from');
  const parts = codeParts(root, String(base));
  const diff = parts.flatMap((part) => ('why' in part ? [] : [part]));
  const left = parts.flatMap((part) => ('why' in part ? [part] : []));
  const facts = factsCovering(
    root,
    diff.map((part) => part.path),
  );
  const bound = facts.map((fact) => describeFact(root, fact)).join('\n');
  const sections = facts.length ? [{ path: 'bound facts', text: bound }, ...diff] : diff;
  return { sections, left };
};

// The instructions and the phase's own documents.
const documents = (root: string, { kind, phase }: BriefRequest): readonly Section[] => {
  const agent = readText(pluginFile('agents', `${AGENT_OF[kind]}.md`));
  if (!agent) {
    throw new Error(
      `the reviewer instructions agents/${AGENT_OF[kind]}.md are missing from the plugin`,
    );
  }
  const folder = phaseDir(root, phase);
  const scope = folder ? readText(join(folder, 'scope.md')) : null;
  if (!folder || !scope) throw new Error(`phase ${phase} has no scope.md to review`);
  const tasks = readText(join(folder, 'tasks.md'));
  return [
    { path: 'reviewer instructions', text: instructionsOf(agent) },
    { path: 'scope.md', text: scope },
    ...(tasks ? [{ path: 'tasks.md', text: tasks }] : []),
  ];
};

export const buildBrief = (root: string, reviewing: BriefRequest): Brief => {
  const { kind, phase, provider, base = null } = reviewing;
  const own = documents(root, reviewing);
  const { sections, left } = kind === 'docs' ? learned(root) : changed(root, base);
  const title = `Phase ${phase}, ${kind} review.${base ? ` Base commit: ${base}.` : ''}`;
  return assemble({ providerKind: provider.kind, title, sections: [...own, ...sections], left });
};
