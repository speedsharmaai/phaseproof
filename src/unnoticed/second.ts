// The second look: a slower command on the parts that are still unnoticed.
import { isOver, timedRun, tryUnchanged, type Bench, type Limits, type Refused } from './bench';
import { tryPart, undoneAtOnce, type FirstLook, type Stage, type Tried } from './looks';
import { hasPassed } from './output';
import type { SourceFile } from './split';

export type Second =
  | { readonly state: 'none' | 'skipped-time' }
  | { readonly state: 'failed'; readonly reason: Refused['reason'] }
  | { readonly state: 'ran'; readonly isAllPassing: boolean };

export type SecondLook = {
  readonly second: Second;
  readonly tried: readonly Tried[];
  // What the two first runs of the second command printed, when both passed.
  readonly output: string;
};

const quickOnly = (one: Tried): Tried =>
  one.answer.result === 'unnoticed' ? { ...one, isQuickOnly: true } : one;

const passesWithoutUnnoticed = async (
  stage: Stage,
  files: readonly SourceFile[],
  first: FirstLook,
): Promise<boolean | null> => {
  stage.bench.say('second look: undoing the unnoticed parts at once');
  const versions = undoneAtOnce(files, first.loaded, (file) =>
    first.tried.flatMap((one) =>
      one.file === file && one.answer.result === 'unnoticed' ? [one.part] : [],
    ),
  );
  const run = await timedRun(stage, versions);
  return run && hasPassed(run, stage.command.noise);
};

const tryEach = async (stage: Stage, first: FirstLook): Promise<readonly Tried[]> => {
  const count = first.tried.filter(({ answer }) => answer.result === 'unnoticed').length;
  const tried: Tried[] = [];
  const started: Tried[] = [];
  for (const one of first.tried) {
    if (one.answer.result !== 'unnoticed') {
      tried.push(one);
      continue;
    }
    started.push(one);
    stage.bench.say(`second look: undoing part ${started.length} of ${count}`);
    const answer = await tryPart(stage, one.file, one.part);
    tried.push(answer ? { ...one, answer } : quickOnly(one));
  }
  return tried;
};

type Asked = {
  readonly bench: Bench;
  readonly limits: Limits;
  readonly change: Stage['change'];
  readonly then: string | null;
};

export const secondLook = async (
  { bench, limits, change, then }: Asked,
  files: readonly SourceFile[],
  first: FirstLook,
): Promise<SecondLook> => {
  const isNeeded = then !== null && first.tried.some((one) => one.answer.result === 'unnoticed');
  const asItWas = { tried: first.tried, output: '' };
  if (!isNeeded) return { ...asItWas, second: { state: 'none' } };
  if (isOver(bench, limits)) {
    return { ...asItWas, second: { state: 'skipped-time' }, tried: first.tried.map(quickOnly) };
  }
  const command = await tryUnchanged(bench, then, limits);
  if ('reason' in command) {
    return { ...asItWas, second: { state: 'failed', reason: command.reason } };
  }
  const stage = { bench, limits, command, change };
  const isAllPassing = await passesWithoutUnnoticed(stage, files, first);
  const tried = isAllPassing === false ? await tryEach(stage, first) : first.tried;
  return {
    second: { state: 'ran', isAllPassing: isAllPassing === true },
    tried: isAllPassing === null ? tried.map(quickOnly) : tried,
    output: command.output,
  };
};
