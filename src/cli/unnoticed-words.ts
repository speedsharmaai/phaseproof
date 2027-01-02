// What `unnoticed` says when it has no result to show.
import { gitSaid } from '../affected';
import { printable } from '../kernel';

export const noTestCommand = (root: string): string =>
  `there is no test command to run: there is no package.json with a test script in ${printable(root)}, where the tests run. Name one with --test "<cmd>".`;

export const STOPPED =
  'stopped before the end, so there is no result. The copy was removed and your project was not changed.';

export type RunRefusal = 'tests-fail' | 'tests-late' | 'setup-fails' | 'setup-late';

const WHY: Readonly<Record<RunRefusal, string>> = {
  'tests-fail':
    'the tests fail before anything is undone (or pass only once), so nothing was tried. The end of the run that failed:',
  'tests-late':
    'the tests did not finish within 10 minutes with nothing undone, and were stopped, so nothing was tried. The end of what they printed:',
  'setup-fails': '--setup failed in the copy, so nothing was tried. The end of what it printed:',
  'setup-late':
    '--setup did not finish within 10 minutes and was stopped, so nothing was tried. The end of what it printed:',
};

const COPY =
  'The tests ran in a copy of your project, which is not a git repository and does not hold the files git ignores.';

const INSTALLS =
  'node_modules is not brought into the copy when --setup is given, so that command has to install as well';

const testsFailFix = (hasSetup: boolean): string => {
  const setup = hasSetup
    ? `Check your --setup command: ${INSTALLS}.`
    : `If they need an install or a build there, name it with --setup "<cmd>" (${INSTALLS}).`;
  return `${COPY} ${setup} If some tests need git, give a --test that leaves them out.`;
};

const NEXT: Readonly<Record<Exclude<RunRefusal, 'tests-fail'>, string>> = {
  'tests-late': `${COPY} Name a quicker command with --test, or one that does not keep watching for changes.`,
  'setup-fails': `Fix the command and run this again. ${INSTALLS}.`,
  'setup-late':
    'Name a quicker command with --setup, or one that does not keep watching for changes.',
};

type Refused = {
  readonly reason: RunRefusal;
  // The last lines of the run that failed.
  readonly tail: string;
  readonly hasSetup: boolean;
  // Where the command ran, when it was started from a folder below it.
  readonly startsAt: string | null;
};

export const runRefusal = ({ reason, tail, hasSetup, startsAt }: Refused): string => {
  const next = reason === 'tests-fail' ? testsFailFix(hasSetup) : NEXT[reason];
  const where =
    startsAt === null
      ? ''
      : ` The command ran in ${printable(startsAt)}, not in the folder you are in.`;
  const printed = tail.trim() === '' ? '(it printed nothing)' : tail.trimEnd();
  return `${WHY[reason]}\n\n${printed}\n\n${next}${where}`;
};

export const runFailed = (error: unknown): string =>
  `the run could not be finished (${gitSaid(error)}), so there is no result. Your project was not changed, and the copy was removed. Fix what that names, then run this again.`;
