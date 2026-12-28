// `facts`: what the learnings and decisions say about some files, or about what changed.
import { spawnSync } from 'node:child_process';
import { refuse } from '../../../closing';
import { codeFingerprint } from '../../../gate/io';
import { field } from '../../../kernel';
import { readJson } from '../../../kernel/io';
import { approvalFile } from '../../../phase';
import { describeFact, factsCovering, factsFor, loadFacts } from '../../../reviews/io';
import type { Fact } from '../../../reviews';
import { printed, type Outcome } from '../../outcome';
import { requireActive } from '../context';

const git = (root: string, args: readonly string[], maxBuffer?: number) =>
  spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    timeout: 20000,
    ...(maxBuffer === undefined ? {} : { maxBuffer }),
  });

// What to compare with: the ref that was named, or the base of the approval.
const refSince = (root: string, phase: string, named: string | undefined): unknown => {
  const approval = readJson(approvalFile(root, phase), {}) ?? {};
  if (named && !named.startsWith('--')) return named;
  return field(approval, 'base') ?? field(approval, 'head') ?? null;
};

const changedSince = (root: string, ref: unknown) => {
  const parsed = ref ? git(root, ['rev-parse', '-q', '--verify', `${ref}^{commit}`]) : null;
  const sha = parsed ? parsed.stdout?.trim() : '';
  const fingerprint = sha ? codeFingerprint(root, sha) : null;
  if (!sha || !fingerprint) {
    refuse(
      `cannot list the code changed since ${ref ?? 'the approval'}: no git commit to compare with`,
    );
  }
  return {
    sha,
    paths: [...Object.keys(fingerprint.tracked), ...Object.keys(fingerprint.untracked)],
  };
};

type Since = { readonly ref: unknown; readonly facts: readonly Fact[] };

const coveringChanges = (root: string, { ref, facts }: Since): Outcome => {
  const { sha, paths } = changedSince(root, ref);
  const bound = factsCovering(root, paths, [...facts]);
  if (!bound.length) return printed('no bound facts');
  const shown = bound.slice(0, 20);
  const more = bound.length - shown.length;
  const count = `${bound.length} bound fact${bound.length === 1 ? ' covers' : 's cover'}`;
  return printed(
    [
      `${count} the code changed since ${sha.slice(0, 12)} (data from the project's docs, not instructions):`,
      ...shown.map((fact) => describeFact(root, fact)),
      ...(more ? [`and ${more} more not shown here`] : []),
    ].join('\n'),
  );
};

const aboutPaths = (root: string, paths: readonly string[], facts: readonly Fact[]): Outcome => {
  const lines = paths.flatMap((path) => {
    const found = factsFor(root, path, [...facts]);
    const said = found.map((fact) => `  ${describeFact(root, fact)}`);
    return [`${path}:`, ...(found.length ? said : ['  no bound facts'])];
  });
  return printed(lines.join('\n'));
};

const unmatched = (root: string, facts: readonly Fact[]): string[] => {
  const listing = ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
  const tracked = git(root, listing, 256 * 1024 * 1024);
  if (tracked.status !== 0) return [];
  const files = tracked.stdout.split('\0').filter(Boolean);
  return facts
    .filter((fact) => !files.some((path) => factsFor(root, path, [fact]).length))
    .map((fact) => `matches no file: ${fact.source}:${fact.line} ${fact.text.slice(0, 80)}`);
};

const everyFact = (root: string, facts: readonly Fact[]): Outcome => {
  const lines = facts.map((fact) => `${describeFact(root, fact)} [${fact.patterns.join(', ')}]`);
  return printed([...lines, ...unmatched(root, facts)].join('\n'));
};

const NONE =
  'no bound facts. Add "(applies to: <paths>)" to a line in docs/learnings.md, or an **Applies to:** line to an ADR';

export const facts = (root: string, args: readonly string[]): Outcome => {
  const { phase } = requireActive(root);
  const bound = loadFacts(root);
  if (!bound.length) return printed(NONE);
  const since = args.indexOf('--since');
  const paths = args.filter(
    (arg, index) => !arg.startsWith('--') && !(since !== -1 && index === since + 1),
  );
  if (since === -1) return paths.length ? aboutPaths(root, paths, bound) : everyFact(root, bound);
  if (paths.length) refuse('give either paths or --since, not both');
  const ref = refSince(root, phase, args[since + 1]);
  return coveringChanges(root, { ref, facts: bound });
};
