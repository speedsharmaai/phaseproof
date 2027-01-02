// The first look: each file broken on purpose, everything undone at once, and then each part.
import { isOver, timedRun, type Bench, type Command, type Limits, type Versions } from './bench';
import { judgeRun, type Answer, type Change } from './judge';
import { hasPassed } from './output';
import { undo, type Part } from './parts';
import type { SourceFile } from './split';

export type Result = Answer['result'] | 'not-loaded' | 'not-tried';

export type Tried = {
  readonly file: SourceFile;
  readonly part: Part;
  readonly answer: Answer | { readonly result: 'not-loaded' | 'not-tried' };
  // The slower command was cut off before it could answer.
  readonly isQuickOnly: boolean;
};

export type Stage = {
  readonly bench: Bench;
  readonly limits: Limits;
  readonly command: Command;
  readonly change: Change;
};

// Not there for a file that the time limit left unchecked.
export type Loaded = ReadonlyMap<SourceFile, boolean>;

const BROKEN = ')]} broken on purpose\n';

const breakEach = async (stage: Stage, files: readonly SourceFile[]): Promise<Loaded> => {
  const withParts = files.filter(({ parts }) => parts.length > 0);
  const found = new Map<SourceFile, boolean>();
  for (const [at, file] of withParts.entries()) {
    if (isOver(stage.bench, stage.limits)) break;
    stage.bench.say(`breaking file ${at + 1} of ${withParts.length} on purpose`);
    const run = await timedRun(stage, new Map([[file.path, `${BROKEN}${file.current}`]]));
    if (run) found.set(file, !hasPassed(run, stage.command.noise));
  }
  return found;
};

// The parts asked for, and the left-out changes of every file the tests may read. A renamed export
// needs its old import back to load.
export const undoneAtOnce = (
  files: readonly SourceFile[],
  loaded: Loaded,
  partsOf: (file: SourceFile) => readonly Part[],
): Versions =>
  new Map(
    files.flatMap((file) => {
      const isRead = loaded.get(file) ?? file.parts.length === 0;
      const parts = isRead ? [...partsOf(file), ...file.leftOut] : [];
      return parts.length === 0 ? [] : [[file.path, undo(file.current, parts)] as const];
    }),
  );

// Whether the tests pass with all of the change undone. False also where that was not run.
const passesWithout = async (
  stage: Stage,
  files: readonly SourceFile[],
  loaded: Loaded,
): Promise<boolean> => {
  if (![...loaded.values()].includes(true)) return false;
  stage.bench.say('undoing all of the change at once');
  const run = await timedRun(
    stage,
    undoneAtOnce(files, loaded, (file) => file.parts),
  );
  return run !== null && hasPassed(run, stage.command.noise);
};

export const tryPart = async (
  stage: Stage,
  file: SourceFile,
  part: Part,
): Promise<Answer | null> => {
  const text = undo(file.current, [part]);
  if (isOver(stage.bench, stage.limits)) return null;
  if (await stage.bench.breaksSyntax(file.path, text)) {
    return { result: 'inconclusive', why: { kind: 'syntax' } };
  }
  const run = await timedRun(stage, new Map([[file.path, text]]));
  return run && judgeRun(run, stage.change, { file, part, noise: stage.command.noise });
};

type Each = {
  readonly loaded: Loaded;
  readonly isAllPassing: boolean;
};

const answerFor = async (
  stage: Stage,
  { loaded, isAllPassing }: Each,
  [file, part]: readonly [SourceFile, Part],
): Promise<Tried['answer']> => {
  const isRead = loaded.get(file);
  if (isRead === false) return { result: 'not-loaded' };
  if (isRead === undefined) return { result: 'not-tried' };
  if (isAllPassing) return { result: 'unnoticed' };
  return (await tryPart(stage, file, part)) ?? { result: 'not-tried' };
};

export type FirstLook = {
  readonly tried: readonly Tried[];
  readonly loaded: Loaded;
  readonly isAllPassing: boolean;
};

export const firstLook = async (stage: Stage, files: readonly SourceFile[]): Promise<FirstLook> => {
  const loaded = await breakEach(stage, files);
  const isAllPassing = await passesWithout(stage, files, loaded);
  const pairs = files.flatMap((file) => file.parts.map((part) => [file, part] as const));
  const toTry = isAllPassing ? 0 : pairs.filter(([file]) => loaded.get(file) === true).length;
  const tried: Tried[] = [];
  const started: (readonly [SourceFile, Part])[] = [];
  for (const pair of pairs) {
    if (!isAllPassing && loaded.get(pair[0]) === true) {
      started.push(pair);
      stage.bench.say(`undoing part ${started.length} of ${toTry}`);
    }
    const answer = await answerFor(stage, { loaded, isAllPassing }, pair);
    tried.push({ file: pair[0], part: pair[1], answer, isQuickOnly: false });
  }
  return { tried, loaded, isAllPassing };
};
