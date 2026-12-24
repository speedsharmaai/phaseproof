// What a fault step may say, which depends on whether it breaks a service or a mock.
import { isRecord } from '../../kernel';
import { MOCK_ACTIONS, SERVICE_ACTIONS } from './actions';
import { isWhole, when, type Broken } from './values';

const KEYS = ['service', 'api', 'method', 'path', 'ms', 'status', 'json'];

const MOCK_KEYS: Readonly<Record<string, readonly string[]>> = {
  slow: ['api', 'method', 'path', 'ms', 'status', 'json'],
  error: ['api', 'method', 'path', 'status'],
  drop: ['api', 'method', 'path'],
  restore: ['api'],
};

type Step = Readonly<Record<string, unknown>>;

const missingBroken = (step: Step, allowed: readonly string[]): readonly Broken[] => {
  const optional = ['method', 'json', ...(step['action'] === 'slow' ? ['status'] : [])];
  return allowed
    .filter((key) => !optional.includes(key) && step[key] === undefined)
    .map((key) => [key, 'is missing']);
};

const valueBroken = ({ action, ms, status, json }: Step): readonly Broken[] => [
  ...when(
    ms !== undefined && !isWhole(ms, 1, 60_000),
    'ms',
    'must be a whole number of milliseconds from 1 to 60000',
  ),
  ...when(
    action === 'error' && status !== undefined && !isWhole(status, 400, 599),
    'status',
    'must be an error status from 400 to 599',
  ),
  ...when(
    action === 'slow' && status !== undefined && !isWhole(status, 100, 599),
    'status',
    'must be a status code',
  ),
  ...when(json !== undefined && !isRecord(json), 'json', 'must be one JSON object'),
];

export const faultBroken = (step: Step): readonly Broken[] => {
  // Only text is a name: anything else is not one of the actions.
  const action = typeof step['action'] === 'string' ? step['action'] : '';
  const forService = SERVICE_ACTIONS.includes(action);
  if (!forService && !MOCK_ACTIONS.includes(action)) {
    return [['action', `must be one of ${[...SERVICE_ACTIONS, ...MOCK_ACTIONS].join(', ')}`]];
  }
  const allowed = forService ? ['service'] : (MOCK_KEYS[action] ?? []);
  return [
    ...KEYS.filter((key) => step[key] !== undefined && !allowed.includes(key)).map(
      (key): Broken => [key, `is not used by ${action}`],
    ),
    ...missingBroken(step, allowed),
    ...valueBroken(step),
  ];
};
