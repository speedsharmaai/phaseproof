// What a step should do and what it did, in sentences.
import { entriesOf, field, needed, textValue } from '../kernel';
import type { Hide } from './hide';
import { AS_IS } from './hide';

// A wait holds the step it repeats. Nothing phaseproof accepts nests them, so this only ends a
// file that was made to.
const MAX_NESTING = 1000;

const tooDeep = (): RangeError => new RangeError('Maximum call stack size exceeded');

const ref = (text: string): string =>
  text.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, '(the $1 kept earlier)');

const shownText = (value: unknown, hide: Hide): string => ref(textValue(hide.text(value)));

const val = (value: unknown, hide: Hide): string =>
  typeof value === 'string'
    ? `"${shownText(value, hide)}"`
    : ref(JSON.stringify(hide.deep(value)) ?? 'nothing');

type List = { readonly of: unknown; readonly joiner?: string };

const listed = ({ of, joiner = ' is ' }: List, hide: Hide): string =>
  entriesOf(of)
    .map(([key, value]) => `${hide.text(key)}${joiner}${val(value, hide)}`)
    .join(', ');

const seconds = (count: unknown): string => `${count} second${count === 1 ? '' : 's'}`;

const times = (count: unknown): string => `${count} time${count === 1 ? '' : 's'}`;

const FAULTS: Readonly<Record<string, unknown>> = {
  stop: 'is stopped',
  start: 'is started again',
  pause: 'is paused',
  resume: 'carries on',
  disconnect: 'is cut off from the network',
  connect: 'is connected again',
  slow: 'answers slowly',
  error: 'answers with an error',
  drop: 'drops the connection',
  restore: 'answers normally again',
};

type Words = (step: unknown, hide: Hide) => string;

const answer: Words = (step, hide) => {
  const expect = needed(step, 'expect') ?? {};
  const status = field(expect, 'status');
  const json = field(expect, 'json');
  const headers = field(expect, 'headers');
  const parts = [
    ...(status === undefined ? [] : [`status ${[status].flat().join(' or ')}`]),
    ...(json ? [listed({ of: json }, hide)] : []),
    ...(headers ? [listed({ of: headers, joiner: ' header holds ' }, hide)] : []),
  ];
  return parts.length ? `An answer with ${parts.join(', ')}.` : 'An answer.';
};

const command: Words = (step, hide) => {
  const expect = needed(step, 'expect') ?? {};
  const output = field(expect, 'output');
  const prints = output ? ` and prints ${val(field(output, 'contains'), hide)}` : '';
  return `The command ends with code ${field(expect, 'exit') ?? 0}${prints}.`;
};

const message: Words = (step, hide) => {
  const match = field(step, 'match');
  const where = match ? ` where ${listed({ of: match }, hide)}` : '';
  const topic = hide.text(field(step, 'topic'));
  return `A message on ${topic}${where}, within ${seconds(field(step, 'within'))}.`;
};

const call: Words = (step, hide) => {
  const status = field(step, 'status');
  const answered = status === undefined ? '' : `, answered ${status}`;
  const path = shownText(field(step, 'path'), hide);
  return `${hide.text(field(step, 'api'))} receives ${field(step, 'method')} ${path} exactly ${times(field(step, 'count'))}${answered}.`;
};

const fault: Words = (step, hide) => {
  const service = field(step, 'service');
  const what =
    service === undefined ? `The ${hide.text(field(step, 'api'))} API` : shownText(service, hide);
  const action = field(step, 'action');
  return `${what} ${FAULTS[`${action}`] ?? action}.`;
};

const reply: Words = (step, hide) =>
  `A message back where ${listed({ of: field(step, 'match') ?? {} }, hide)}, within ${seconds(field(step, 'within'))}.`;

const WORDS: ReadonlyMap<unknown, Words> = new Map<unknown, Words>([
  ['request', answer],
  ['run', command],
  ['send', (step, hide) => `The message is put on ${hide.text(field(step, 'topic'))}.`],
  ['receive', message],
  ['called', call],
  ['fault', fault],
  ['realtime', reply],
  ['browser', () => 'The browser can do this on the page.'],
]);

// The step and, when it is a wait, what it waits for, down to the one that does something.
const polled = (step: unknown): readonly unknown[] => {
  const found = [step];
  for (const held of found) {
    if (needed(held, 'kind') !== 'wait') break;
    if (found.length > MAX_NESTING) throw tooDeep();
    found.push(field(held, 'poll') ?? {});
  }
  return found;
};

export const expected = (step: unknown, hide: Hide = AS_IS): string => {
  const chain = polled(step);
  const last = chain.at(-1);
  const inner = WORDS.get(field(last, 'kind'))?.(last, hide) ?? 'It works.';
  return chain.slice(0, -1).reduceRight<string>((said, wait) => {
    const lowered = said.replace(/^(An?|The) /, (start) => start.toLowerCase());
    return `Within ${seconds(field(wait, 'within'))}: ${lowered}`;
  }, inner);
};

const at = (value: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce(
      (held, key) =>
        held !== null && typeof held === 'object' && Object.hasOwn(held, key)
          ? field(held, key)
          : undefined,
      value,
    );

type Seen = { readonly step: unknown; readonly seen: unknown; readonly hide: Hide };

const answered = ({ step, seen, hide }: Seen): string => {
  const json = field(needed(step, 'expect'), 'json') ?? {};
  const values = Object.keys(Object(json)).map(
    (path) => `${hide.text(path)} is ${val(at(field(seen, 'json'), path), hide)}`,
  );
  return `The answer had ${[`status ${field(seen, 'status')}`, ...values].join(', ')}.`;
};

const browsed = ({ seen }: Seen): string => {
  const shots = field(field(seen, 'screenshots'), 'length');
  const videos = field(seen, 'videos') ?? 0;
  return `It did. ${shots ?? 0} screenshot${shots === 1 ? '' : 's'} and ${videos} video${field(seen, 'videos') === 1 ? '' : 's'} were kept.`;
};

const RESULTS: ReadonlyMap<unknown, (found: Seen) => string> = new Map<
  unknown,
  (found: Seen) => string
>([
  ['request', answered],
  ['run', ({ seen }) => `It ended with code ${field(seen, 'exit')}.`],
  ['send', () => 'Sent.'],
  [
    'receive',
    ({ seen }) => {
      const count = field(seen, 'count');
      return `${count} matching message${count === 1 ? '' : 's'} arrived.`;
    },
  ],
  ['called', ({ seen }) => `Seen ${times(field(seen, 'count'))}.`],
  ['fault', () => 'Done.'],
  ['realtime', ({ seen }) => `It arrived (message ${field(seen, 'count')} on the connection).`],
  ['browser', browsed],
]);

export const happened = (step: unknown, seen: unknown, hide: Hide = AS_IS): string => {
  const isWait = needed(step, 'kind') === 'wait';
  const inner = isWait ? field(step, 'poll') : step;
  if (!seen) return 'It held.';
  return RESULTS.get(field(inner, 'kind'))?.({ step: inner, seen, hide }) ?? 'It held.';
};

// A step as written, or what it saw: its own field names and its kind and action stay, everything
// under them is the project's.
export const shown = (value: unknown, hide: Hide, depth = 0): unknown => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return hide.deep(value);
  if (depth > MAX_NESTING) throw tooDeep();
  const under = (key: string, held: unknown): unknown => {
    if (key === 'kind' || key === 'action') return held;
    return key === 'expect' || key === 'poll' ? shown(held, hide, depth + 1) : hide.deep(held);
  };
  return Object.fromEntries(Object.entries(value).map(([key, held]) => [key, under(key, held)]));
};
