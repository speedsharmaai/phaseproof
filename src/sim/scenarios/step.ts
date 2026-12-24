// One step of a scenario, checked against what its kind needs and what sim.json lists.
import { isRecord } from '../../kernel';
import { LIMITS, POLLABLE, STEP_KINDS } from './limits';
import { captureOf, referencesIn } from './references';
import { expectBroken } from './step-expect';
import { faultBroken } from './step-fault';
import { kindBroken } from './step-kinds';
import { sharedBroken, type Listed } from './step-values';
import { at, isText, isWhole, when, type Broken, type Found } from './values';

const SLEEPS: readonly unknown[] = ['sleep', 'delay', 'pause'];
const FIXED = ['seconds', 'ms', 'duration', 'for', 'sleep'];
const NO_SLEEP = 'a fixed sleep is not allowed: use a wait step with a condition and a limit';

type Step = Readonly<Record<string, unknown>>;

export type Context = Listed & {
  // Whether an earlier step makes a capture of this name.
  readonly isEarlier: (name: string) => boolean;
};

type Place = { readonly label: string; readonly isPoll: boolean };

type Wanted = { readonly need: readonly string[]; readonly may: readonly string[] };

const isList = (value: unknown): value is readonly string[] => Array.isArray(value);

// What the kind of a step needs, or the reason there is no such kind.
const wantedOf = ({ kind }: Step, isPoll: boolean): Wanted | readonly Broken[] => {
  if (SLEEPS.includes(kind)) return [['kind', NO_SLEEP]];
  const spec: unknown = Reflect.get(STEP_KINDS, String(kind));
  if (!spec || (isPoll && !POLLABLE.includes(kind))) {
    const kinds = isPoll ? POLLABLE : Object.keys(STEP_KINDS);
    return [['kind', `must be one of ${kinds.join(', ')}`]];
  }
  const need: unknown = Reflect.get(spec, 'need');
  const may: unknown = Reflect.get(spec, 'may');
  // A name that every object has ("constructor") is not a kind: the file cannot be read.
  if (!isList(need) || !isList(may)) throw new TypeError('not a kind of step');
  return { need, may };
};

const keyBroken = (step: Step, { need, may }: Wanted, isPoll: boolean): readonly Broken[] => {
  const extra = isPoll ? [] : ['says', 'capture', 'timeout'];
  const allowed = ['kind', ...need, ...may, ...extra];
  return [
    ...when(
      Object.keys(step).some((key) => !allowed.includes(key)),
      'keys',
      'a key that is not part of this kind of step',
    ),
    ...need.filter((key) => step[key] === undefined).map((key): Broken => [key, 'is missing']),
    ...when(
      !isPoll && !isText(step['says'], LIMITS.says),
      'says',
      'needs one plain sentence a tester can read',
    ),
  ];
};

const calledBroken = ({ kind, status }: Step): readonly Broken[] =>
  when(
    kind === 'called' && status !== undefined && !isWhole(status, 100, 599),
    'status',
    'must be a status code',
  );

const referenceBroken = (step: Step, isEarlier: Context['isEarlier']): readonly Broken[] =>
  referencesIn(step)
    .filter((token) => !isEarlier(captureOf(token)))
    .map(() => ['capture', 'a {{reference}} names a capture that no earlier step makes']);

const pollFound = (step: Step, context: Context, label: string): readonly Found[] => {
  const poll = step['poll'];
  const isPollable = isRecord(poll) && POLLABLE.includes(poll['kind']);
  const inner = isPollable
    ? stepFound(poll, context, { label: `${label} poll`, isPoll: true })
    : at(label, [['poll', `must be a ${POLLABLE.join(', ')} step to repeat until it holds`]]);
  const isAimless = isRecord(poll) && poll['expect'] === undefined && poll['kind'] !== 'called';
  return [
    ...inner,
    ...at(label, when(isAimless, 'poll', 'needs an expect, the condition to wait for')),
  ];
};

export const stepFound = (step: unknown, context: Context, place: Place): readonly Found[] => {
  const { label, isPoll } = place;
  if (!isRecord(step)) return at(label, [['step', 'must be an object']]);
  const wanted = wantedOf(step, isPoll);
  if (!('need' in wanted)) return at(label, wanted);
  const { kind } = step;
  if (kind === 'wait' && FIXED.some((key) => key in step)) return at(label, [['kind', NO_SLEEP]]);
  return [
    ...at(label, [
      ...keyBroken(step, wanted, isPoll),
      ...sharedBroken(step, context),
      ...kindBroken(step, context),
      ...expectBroken(kind, step['expect']),
      ...calledBroken(step),
      ...(kind === 'fault' ? faultBroken(step) : []),
    ]),
    ...(kind === 'wait' ? pollFound(step, context, label) : []),
    ...at(label, referenceBroken(step, context.isEarlier)),
  ];
};
