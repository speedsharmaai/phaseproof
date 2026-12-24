// The rules of one kind of step each.
import { isRecord } from '../../kernel';
import { LIMITS, PATH } from './limits';
import { headersBroken, type Listed } from './step-values';
import { isShort, when, type Broken } from './values';

type Step = Readonly<Record<string, unknown>>;

const TEST_FILE = /^[a-z0-9][a-z0-9._-]{0,60}\.spec\.mjs$/;
const NO_SLEEP = 'a fixed sleep is not allowed: use a wait step with a condition and a limit';

const isArgument = (argument: unknown): argument is string =>
  typeof argument === 'string' && argument.length <= LIMITS.text;

const argvBroken = (argv: unknown): readonly Broken[] => {
  const listed: readonly unknown[] = Array.isArray(argv) ? argv : [];
  if (!listed.length || listed.length > LIMITS.argv || !listed.every(isArgument)) {
    return [['argv', `must be a list of 1 to ${LIMITS.argv} text arguments`]];
  }
  const [tool = ''] = listed;
  if (tool.startsWith('-') || tool === '') {
    return [['argv', 'must start with the name of a tool, not an option']];
  }
  const sleeps = listed.some((argument) => argument.split(/[^A-Za-z0-9_]+/).includes('sleep'));
  return when(sleeps, 'argv', NO_SLEEP);
};

const isMessage = (value: unknown): boolean =>
  typeof value === 'string' ? value.length <= LIMITS.text : isRecord(value);

const realtimeBroken = ({ send, match }: Step): readonly Broken[] => [
  ...when(!isMessage(send), 'send', 'must be text or one JSON object'),
  ...when(
    isRecord(match) && !Object.keys(match).length,
    'match',
    'must name at least one field of the message to wait for',
  ),
];

const viewportBroken = (viewport: unknown, browser: unknown): readonly Broken[] => {
  if (!browser) {
    const needed =
      'needs a "browser" section in sim.json: the Playwright version, the app address and the ' +
      'sizes';
    return [['kind', needed]];
  }
  const sizes = (isRecord(browser) ? browser['viewports'] : undefined) ?? { desktop: 1 };
  return when(
    viewport !== undefined && !Object.hasOwn(new Object(sizes), String(viewport)),
    'viewport',
    'must be one of the sizes listed under browser.viewports in sim.json',
  );
};

const browserBroken = ({ test, viewport }: Step, { browser }: Listed): readonly Broken[] => [
  ...when(
    !(typeof test === 'string' && TEST_FILE.test(test)),
    'test',
    'must be the name of one file in sim/browser/ ending in .spec.mjs, with no folder',
  ),
  ...viewportBroken(viewport, browser),
];

const fieldsBroken = (step: Step): readonly Broken[] =>
  ['match', 'body'].flatMap((key) => {
    const value = step[key];
    const isPaths =
      isRecord(value) &&
      isShort(value, LIMITS.entries) &&
      Object.keys(value).every((name) => PATH.test(name));
    const isBad = step['kind'] !== 'request' && value !== undefined && !isPaths;
    return when(isBad, key, 'must be an object of dotted field paths');
  });

export const kindBroken = (step: Step, listed: Listed): readonly Broken[] => {
  const { kind, message } = step;
  return [
    ...headersBroken(step),
    ...(kind === 'run' ? argvBroken(step['argv']) : []),
    ...(kind === 'realtime' ? realtimeBroken(step) : []),
    ...(kind === 'browser' ? browserBroken(step, listed) : []),
    ...when(kind === 'send' && !isMessage(message), 'message', 'must be text or one JSON object'),
    ...fieldsBroken(step),
  ];
};
