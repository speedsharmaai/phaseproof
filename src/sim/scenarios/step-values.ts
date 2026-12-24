// The rules for single values that several kinds of step share.
import { isRecord } from '../../kernel';
import { BROWSER_TIMEOUT, LIMITS } from './limits';
import { isShort, isText, isWhole, when, type Broken } from './values';

const METHODS: readonly unknown[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'];
const TOPIC = /^[A-Za-z0-9._][A-Za-z0-9._-]{0,248}$/;

export type Step = Readonly<Record<string, unknown>>;

// What sim.json lists, which a step may name.
export type Listed = {
  readonly door: object;
  readonly mocks: object;
  readonly services: object;
  readonly browser: unknown;
};

const isPath = (path: unknown): boolean =>
  isText(path, 500) &&
  path.startsWith('/') &&
  !path.startsWith('//') &&
  ![...path].some((letter) => letter <= ' ' || letter === '#' || letter === '\\');

const isTopic = (topic: unknown): boolean =>
  typeof topic === 'string' && TOPIC.test(topic) && topic !== '.' && topic !== '..';

const timeoutBroken = ({ kind, timeout }: Step): readonly Broken[] => {
  const most = kind === 'browser' ? BROWSER_TIMEOUT : LIMITS.timeout;
  return when(
    timeout !== undefined && !isWhole(timeout, 1, most),
    'timeout',
    `must be a whole number of seconds from 1 to ${most}`,
  );
};

const bounds = ({ within, every, count }: Step): readonly Broken[] => [
  ...when(
    within !== undefined && !isWhole(within, 1, LIMITS.within),
    'within',
    `must be a whole number of seconds from 1 to ${LIMITS.within}`,
  ),
  ...when(
    every !== undefined && !isWhole(every, 1, 30),
    'every',
    'must be a whole number of seconds from 1 to 30',
  ),
  ...when(count !== undefined && !isWhole(count, 0, 10_000), 'count', 'must be a whole number'),
];

// A service may be named by a reference only where a fault is aimed at what an earlier step found.
const isListedService = ({ kind, service }: Step, services: object): boolean => {
  if (typeof service !== 'string') return false;
  if (kind === 'fault' && /^\{\{[^{}]{1,100}\}\}$/.test(service)) return true;
  return Object.hasOwn(services, service);
};

const names = (step: Step, listed: Listed): readonly Broken[] => {
  const { door, api, service } = step;
  return [
    ...when(
      door !== undefined && !Object.hasOwn(listed.door, String(door)),
      'door',
      'must be a service listed under door in sim.json',
    ),
    ...when(
      api !== undefined && !Object.hasOwn(listed.mocks, String(api)),
      'api',
      'must be an API listed under mocks in sim.json',
    ),
    ...when(
      service !== undefined && !isListedService(step, listed.services),
      'service',
      'must be a service of this simulation, listed in sim.json: a step never runs on the host ' +
        'or in another project',
    ),
  ];
};

export const sharedBroken = (step: Step, listed: Listed): readonly Broken[] => {
  const { method, path, topic } = step;
  return [
    ...timeoutBroken(step),
    ...when(
      method !== undefined && !METHODS.includes(method),
      'method',
      `must be one of ${METHODS.join(', ')}`,
    ),
    ...when(
      path !== undefined && !isPath(path),
      'path',
      'must start with one "/" and hold no spaces, "#" or backslashes',
    ),
    ...bounds(step),
    ...when(
      topic !== undefined && !isTopic(topic),
      'topic',
      'must be a plain Kafka topic name: letters, digits, ".", "_" and "-", 1 to 249 ' +
        'characters, not starting with "-"',
    ),
    ...names(step, listed),
  ];
};

const isHeaders = (headers: unknown): boolean =>
  isShort(headers, 20) &&
  isRecord(headers) &&
  Object.values(headers).every((value) => typeof value === 'string');

export const headersBroken = ({ kind, headers }: Step): readonly Broken[] =>
  when(
    kind === 'request' && headers !== undefined && !isHeaders(headers),
    'headers',
    'must be an object of up to 20 text values',
  );
