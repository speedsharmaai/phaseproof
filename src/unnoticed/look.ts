// The whole order of runs over one change, and what came of it.
import { tryUnchanged, type Bench, type Limits, type Refused } from './bench';
import type { Change } from './judge';
import { firstLook, type FirstLook, type Tried } from './looks';
import { missingIn } from './missing';
import { changedNames } from './names';
import { hasSkippedTests } from './output';
import { secondLook, type Second } from './second';
import type { SourceFile } from './split';

export type Asked = {
  readonly files: readonly SourceFile[];
  readonly deleted: readonly { readonly path: string; readonly base: string }[];
  readonly notLooked: number;
  readonly test: string;
  readonly then: string | null;
};

export type Look = {
  readonly tried: readonly Tried[];
  // The changed files that the tests never read.
  readonly notLoaded: readonly string[];
  // No test notices `any` of the change, or none of it in the files they `read`.
  readonly nothingNoticed: 'any' | 'read' | null;
  readonly second: Second;
  readonly isOverBeforeAny: boolean;
  readonly hasSkippedTests: boolean;
  // No file was loaded, and the output names `watchman`.
  readonly suggestsNoWatchman: boolean;
};

export const EMPTY_LOOK: Look = {
  tried: [],
  notLoaded: [],
  nothingNoticed: null,
  second: { state: 'none' },
  isOverBeforeAny: false,
  hasSkippedTests: false,
  suggestsNoWatchman: false,
};

const notLoadedIn = ({ loaded }: FirstLook): readonly string[] =>
  [...loaded].flatMap(([file, isRead]) => (isRead ? [] : [file.path]));

const nothingNoticed = (asked: Asked, first: FirstLook, second: Second): Look['nothingNoticed'] => {
  const isSecondToo = asked.then === null || (second.state === 'ran' && second.isAllPassing);
  if (!first.isAllPassing || !isSecondToo) return null;
  const isEveryRead = asked.files.every(
    (file) => file.parts.length === 0 || first.loaded.get(file) === true,
  );
  return isEveryRead && asked.deleted.length === 0 && asked.notLooked === 0 ? 'any' : 'read';
};

// Something was cut off, and nothing that could have been tried was.
const isNoneTried = ({ tried }: FirstLook): boolean =>
  tried.some(({ answer }) => answer.result === 'not-tried') &&
  tried.every(({ answer }) => ['not-tried', 'not-loaded'].includes(answer.result));

const changeOf = ({ files, deleted }: Asked): Change => ({
  names: changedNames(files, deleted),
  missing: missingIn(files, deleted),
});

export const lookAt = async (
  bench: Bench,
  limits: Limits,
  asked: Asked,
): Promise<Look | Refused> => {
  const command = await tryUnchanged(bench, asked.test, limits);
  if ('reason' in command) return command;
  const change = changeOf(asked);
  const first = await firstLook({ bench, limits, command, change }, asked.files);
  const second = await secondLook({ bench, limits, change, then: asked.then }, asked.files, first);
  const notLoaded = notLoadedIn(first);
  return {
    tried: second.tried,
    notLoaded,
    nothingNoticed: nothingNoticed(asked, first, second.second),
    second: second.second,
    isOverBeforeAny: isNoneTried(first),
    hasSkippedTests: hasSkippedTests(`${command.output}\n${second.output}`),
    suggestsNoWatchman:
      ![...first.loaded.values()].includes(true) && /watchman/i.test(command.output),
  };
};
