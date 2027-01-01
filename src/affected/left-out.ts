// Which files are neither on the list nor a source of names.
import { basename } from 'node:path';
import { isTestOrBesideTests } from '../gate';
import { inStateDir, isDoc } from '../phase';
import { looksSecret } from '../reviews';

export const MAX_BYTES = 1024 * 1024;
export const MAX_LINE = 4096;

const LOCKFILES: ReadonlySet<string> = new Set([
  'package-lock.json',
  'npm-shrinkwrap.json',
  'pnpm-lock.yaml',
  'bun.lockb',
  'go.sum',
  'go.work.sum',
  'packages.lock.json',
  'Package.resolved',
  '.terraform.lock.hcl',
  'conda-lock.yml',
]);

export type LeftOut =
  | 'state'
  | 'secret'
  | 'docs'
  | 'test'
  | 'lockfile'
  | 'generated'
  | 'large'
  | 'binary'
  | 'long-line';

export type Rules = {
  readonly docPaths: readonly string[];
  readonly isGenerated: (path: string) => boolean;
};

export type Content = { readonly size: number; readonly read: () => string | null };

export type Judged =
  | { readonly kept: true; readonly text: string }
  | { readonly kept: false; readonly why: LeftOut | 'unreadable' };

const isLockfile = (path: string): boolean => {
  const name = basename(path);
  return LOCKFILES.has(name) || name.endsWith('.lock') || name.endsWith('.lockfile');
};

const PATH_RULES: readonly (readonly [LeftOut, (path: string, rules: Rules) => boolean])[] = [
  ['state', (path) => path.split('/').some(inStateDir)],
  ['secret', (path) => looksSecret(path)],
  ['docs', (path, { docPaths }) => isDoc(path, docPaths)],
  ['test', (path) => isTestOrBesideTests(path)],
  ['lockfile', (path) => isLockfile(path)],
  ['generated', (path, { isGenerated }) => isGenerated(path)],
];

export const hasLongLine = (text: string): boolean =>
  text.split('\n').some((line) => line.length - (line.endsWith('\r') ? 1 : 0) > MAX_LINE);

// A file its path rules out is never opened, and one that is too large is never read.
export const judgeFile = (path: string, content: Content, rules: Rules): Judged => {
  const ruled = PATH_RULES.find(([, holds]) => holds(path, rules));
  if (ruled) return { kept: false, why: ruled[0] };
  if (content.size > MAX_BYTES) return { kept: false, why: 'large' };
  const text = content.read();
  if (text === null) return { kept: false, why: 'unreadable' };
  if (text.includes('\0')) return { kept: false, why: 'binary' };
  return hasLongLine(text) ? { kept: false, why: 'long-line' } : { kept: true, text };
};
