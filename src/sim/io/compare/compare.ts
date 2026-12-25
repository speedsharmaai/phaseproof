// `sim compare`: the old code twice and the new code once, then every scenario judged.
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { setField } from '../../../kernel';
import { readJson, writeJson } from '../../../kernel/io';
import { approvalFile, ppPath, SCOPE_LINES, scopeList } from '../../../phase';
import { currentPhase, scopeText } from '../../../phase/io';
import { SimRefusal } from '../../environment/refusal';
import { parseRunArgs, type RunArgs } from '../../scenarios/run-args';
import { propertyOf } from '../../scenarios/property';
import { describe, judge } from '../../compare/report';
import type { Three } from '../../compare/screens';
import type { Verdict } from '../../compare/verdict';
import { loadScenarios } from '../scenarios/load';
import { runsDir, type RunEnv } from '../scenarios/run-env';
import type { Done } from '../scenarios/run-finish';
import { loadRun, type ToRun } from '../scenarios/run-load';
import { runOnce } from '../scenarios/run-once';
import { addWorktree, type Worktree } from '../scenarios/run-worktree';
import { compareScenario } from './captures';

type Out = (line: string) => void;

// The last finished compare of a phase, whether it held or not: what a report is built from
// without running anything.
export const lastCompareFile = (root: string, phase: string): string =>
  ppPath(root, 'runs', `phase-${phase}-compare.json`);

export type Comparison = {
  readonly phase: string;
  readonly runs: Three;
  readonly results: readonly Verdict[];
  readonly problems: readonly string[];
  readonly listed: readonly string[];
};

type Asked = ToRun & {
  readonly args: RunArgs;
  readonly phase: string;
  readonly approval: unknown;
  readonly listed: readonly string[];
};

const asked = (root: string, argv: readonly string[]): Asked => {
  const args = parseRunArgs(['--ref', 'base', ...argv]);
  const toRun = loadRun(root, args.names);
  const phase = currentPhase(root);
  const approval = phase ? readJson(approvalFile(root, phase), null) : null;
  if (!phase || !approval) {
    throw new SimRefusal(
      'compare needs an approved phase: its base commit is what "before" is built from, and ' +
        'its scope says what should change',
    );
  }
  const listed = scopeList(scopeText(root, phase), SCOPE_LINES.changesBehaviour);
  return { ...toRun, args, phase, approval, listed };
};

type Side = {
  readonly ref: 'base' | 'head';
  readonly role: string;
  readonly worktree: Worktree;
  readonly references: Done | null;
};

const runSide = async (env: RunEnv, args: RunArgs, side: Side & { out: Out }): Promise<Done> => {
  const { ref, role, worktree, references, out } = side;
  out(`--- ${role}`);
  const startedAt = Date.now();
  const options = {
    ref,
    names: args.names,
    images: ref === 'base' ? args.images : {},
    worktree: ref === 'base' ? worktree : null,
    references,
  };
  const done = await runOnce(env, options, out);
  out(`    ${Math.round((Date.now() - startedAt) / 1000)} s`);
  return done;
};

// The before images are built from one checkout, which lasts for both before runs.
const threeRuns = async (env: RunEnv, { args, approval }: Asked, out: Out): Promise<Three> => {
  const { root, stopper } = env;
  const held: { worktree: Worktree | null } = { worktree: null };
  const stop = stopper.on('worktree', () => held.worktree?.remove());
  try {
    const base = propertyOf(approval, 'base') ?? propertyOf(approval, 'head');
    const worktree = addWorktree(root, base);
    setField(held, 'worktree', worktree);
    const before = { ref: 'base', worktree, out } as const;
    const first = await runSide(env, args, { ...before, role: 'before', references: null });
    const role = 'before again, to see what moves by itself';
    const second = await runSide(env, args, { ...before, role, references: first });
    const after = { ref: 'head', role: 'after', worktree, references: first, out } as const;
    return [first, second, await runSide(env, args, after)];
  } finally {
    held.worktree?.remove();
    stop();
    await stopper.checkpoint();
  }
};

const imagesLine = ([first]: Three): string =>
  Object.entries(first.record.images)
    .map(([service, image]) =>
      image.ref
        ? `${service} is ${image.ref} (${String(image.id).slice(0, 19)}), an image supplied, ` +
          'not built here'
        : `${service} ${image.how}`,
    )
    .join('; ');

type Ended = { readonly results: readonly Verdict[]; readonly startedAt: number };

const sayResults = (runs: Three, { results, startedAt }: Ended, out: Out): void => {
  const count = (status: Verdict['status']): number =>
    results.filter((verdict) => verdict.status === status).length;
  const seconds = Math.round((Date.now() - startedAt) / 1000);
  out(
    `${count('changed')} changed, ${count('unchanged')} unchanged, ${count('noisy')} noisy, ` +
      `${count('failed')} failed, in ${seconds} s`,
  );
  out(`before: ${imagesLine(runs)}`);
};

const keptResult = ({ name, status, changed, noisy, screens }: Verdict): object => ({
  name,
  status,
  fields: [...changed, ...noisy].map(({ capture, field }) => `${capture}.${field}`),
  ...(screens ? { screens } : {}),
});

const keep = (root: string, comparison: Comparison, notRun: readonly string[]): void => {
  const { phase, runs, results, problems, listed } = comparison;
  const record = {
    phase,
    runs: runs.map(({ record }) => record.run),
    listed,
    ...(notRun.length ? { notRun } : {}),
    results: results.map(keptResult),
    problems,
  };
  writeJson(join(runsDir(root), `compare-${randomBytes(4).toString('hex')}.json`), record);
  writeJson(lastCompareFile(root, phase), record);
};

// Runs the three runs and judges them. Throws only when a run could not happen at all.
export const compare = async (
  env: RunEnv,
  argv: readonly string[],
  out: Out,
): Promise<Comparison> => {
  const wanted = asked(env.root, argv);
  const { manifest, phase, listed } = wanted;
  const startedAt = Date.now();
  const runs = await threeRuns(env, wanted, out);
  const names = runs[2].record.scenarios.map(({ name }) => name);
  const notRun = loadScenarios(env.root, manifest)
    .map(({ name }) => name)
    .filter((name) => !names.includes(name));
  const results = names.map((name) => compareScenario(name, runs, manifest.noise ?? []));
  out('--- compared');
  for (const verdict of results) for (const line of describe(verdict)) out(line);
  const problems = judge(results, listed, runs);
  sayResults(runs, { results, startedAt }, out);
  const comparison = { phase, runs, results, problems, listed };
  keep(env.root, comparison, notRun);
  return comparison;
};

export const simCompare = async (env: RunEnv, argv: readonly string[], out: Out): Promise<void> => {
  const { problems } = await compare(env, argv, out);
  if (!problems.length) return;
  const listed = problems.map((problem) => `  ${problem}`).join('\n');
  throw new SimRefusal(`the comparison does not hold:\n${listed}`);
};
