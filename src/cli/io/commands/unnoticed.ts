// `unnoticed`: the parts of a change that no test would miss. Needs no `init`.
import {
  findBase,
  gitOutput,
  isBelowTop,
  lastCommitAt,
  rootOf,
  type Base,
} from '../../../affected/io';
import { refuse } from '../../../closing';
import { attempt } from '../../../kernel';
import { toProjectPath } from '../../../kernel/io';
import { loadConfig } from '../../../phase/io';
import { EMPTY_LOOK, type Look } from '../../../unnoticed';
import { readSplit, runUnnoticed, testCommandOf, warningsFor } from '../../../unnoticed/io';
import type { Split } from '../../../unnoticed/io';
import { affectedRefusal, sinceWords, unchangedWords } from '../../affected-words';
import { message, printed, type Outcome } from '../../outcome';
import { UNNOTICED_USAGE, unnoticedArgs, type UnnoticedAsked } from '../../unnoticed-args';
import { unnoticedReport, type Warned } from '../../unnoticed-report';
import { STOPPED, noTestCommand, runFailed, runRefusal } from '../../unnoticed-words';
import type { Command, Context } from '../context';

// As a shell ends a command that Ctrl-C stopped.
const STOPPED_CODE = 130;

type Call = {
  readonly folder: string;
  readonly root: string;
  readonly asked: UnnoticedAsked;
  readonly base: Extract<Base, { ok: true }>;
};

const callOf = (folder: string, args: readonly string[]): Call => {
  const parsed = unnoticedArgs(args);
  if (!parsed.ok) return refuse(`${parsed.problem}.\n${UNNOTICED_USAGE}`);
  const { asked } = parsed;
  const base = findBase(folder, asked.base);
  if (!base.ok) return refuse(affectedRefusal(base, asked.base));
  return { folder, root: rootOf(folder), asked, base };
};

const splitOf = ({ root, base, asked }: Call): Split => {
  const read = attempt(() => readSplit(root, base.commit, loadConfig(root).docPaths));
  if (read.ok) return read.value;
  return refuse(affectedRefusal({ reason: 'git-failed', error: read.error }, asked.base));
};

const warnedIn = ({ root }: Call, test: string, then: string | null): readonly Warned[] => {
  const commands = [
    ['--test', test],
    ['--then', then],
  ] as const;
  return commands.flatMap(([option, command]) =>
    command === null ? [] : [{ option, steps: warningsFor(root, command) }],
  );
};

// The top the paths start at, when the command was run from a folder below it.
const startOf = ({ folder, root }: Call): string | null =>
  toProjectPath(root, folder) === null ? null : root;

const reportOf = (call: Call, split: Split, ran: { look: Look; warned: readonly Warned[] }) => {
  const { asked, base } = call;
  const { files, deleted, notLooked, hasUncheckedTypes } = split;
  const since = sinceWords(base, asked.base);
  const startsAt = startOf(call);
  const found = { files, deleted: deleted.length, notLooked, hasUncheckedTypes };
  return printed(unnoticedReport({ ...found, ...ran, since, startsAt, asked }));
};

const tried = async (
  call: Call,
  split: Split,
  { progress = () => {} }: Context,
): Promise<Outcome> => {
  const { root, asked } = call;
  const test = testCommandOf(root, asked.test) ?? refuse(noTestCommand(root));
  const { then, setup, minutes } = asked;
  const top = gitOutput(root, ['rev-parse', '--show-toplevel']).replace(/\n$/, '');
  const options = { ...split, top, root, test, then, setup, minutes, say: progress };
  const run = await runUnnoticed(options).catch((error: unknown) => refuse(runFailed(error)));
  if (run.state === 'stopped') return { err: message(STOPPED), code: STOPPED_CODE };
  if (run.state === 'refused') {
    const { reason, tail } = run;
    const startsAt = startOf(call);
    return refuse(runRefusal({ reason, tail, hasSetup: setup !== null, startsAt }));
  }
  return reportOf(call, split, { look: run, warned: warnedIn(call, test, then) });
};

export const unnoticed: Command = async (found, args, context) => {
  const call = callOf(context.folder ?? found, args);
  const split = splitOf(call);
  if (split.changed === 0) {
    const since = sinceWords(call.base, call.asked.base);
    const place = { isBelowTop: isBelowTop(call.root), lastCommit: lastCommitAt(call.root) };
    return printed(unchangedWords(since, place));
  }
  if (split.files.every(({ parts }) => parts.length === 0)) {
    return reportOf(call, split, { look: EMPTY_LOOK, warned: [] });
  }
  return tried(call, split, context);
};
