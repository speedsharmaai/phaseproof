// What a request or run step expects of its answer.
import { isRecord } from '../../kernel';
import { LIMITS, PATH } from './limits';
import { isText, isWhole, when, type Broken } from './values';

const isStatus = (value: unknown): boolean => isWhole(value, 100, 599);

const isStatusList = (value: unknown): boolean =>
  Array.isArray(value) ? value.length > 0 && value.every(isStatus) : isStatus(value);

const isContains = (value: unknown): boolean =>
  isRecord(value) && Object.keys(value).join() === 'contains' && isText(value['contains']);

const namesBadPath = (entries: readonly (readonly [string, unknown])[]): boolean =>
  entries.some(([name]) => !PATH.test(name));

const namesBadHeader = (entries: readonly (readonly [string, unknown])[]): boolean =>
  entries.some(([name, value]) => !/^[a-z][a-z0-9-]*$/.test(name) || typeof value !== 'string');

const listBroken = (key: 'json' | 'headers', value: unknown): readonly Broken[] => {
  if (value === undefined) return [];
  const entries = isRecord(value) ? Object.entries(value) : [];
  if (!entries.length || entries.length > LIMITS.entries) {
    return [[`expect.${key}`, `must list 1 to ${LIMITS.entries} entries`]];
  }
  if (key === 'json') {
    return when(
      namesBadPath(entries),
      'expect.json',
      'names a field that is not a plain dotted path',
    );
  }
  return when(
    namesBadHeader(entries),
    'expect.headers',
    'needs lower-case header names with text values',
  );
};

export const expectBroken = (kind: unknown, expect: unknown): readonly Broken[] => {
  if (expect === undefined) return [];
  const known = kind === 'run' ? ['exit', 'output'] : ['status', 'json', 'headers'];
  if (!isRecord(expect) || Object.keys(expect).some((key) => !known.includes(key))) {
    return [['expect', `must be an object with only ${known.join(', ')}`]];
  }
  const { exit, status, output, json, headers } = expect;
  return [
    ...when(
      exit !== undefined && !isWhole(exit, 0, 255),
      'expect.exit',
      'must be a whole number from 0 to 255',
    ),
    ...when(
      status !== undefined && !isStatusList(status),
      'expect.status',
      'must be a status code or a list of them',
    ),
    ...when(
      output !== undefined && !isContains(output),
      'expect.output',
      'must be {"contains": text}',
    ),
    ...listBroken('json', json),
    ...listBroken('headers', headers),
  ];
};
