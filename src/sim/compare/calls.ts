// The calls a mock answered, as they are kept: how one is read, and what two of them differ in.
import { isDeepStrictEqual } from 'node:util';
import { attempt, parseJson } from '../../kernel';
import type { NoiseRule } from '../environment/manifest-types';
import { getPath } from '../scenarios/fill';
import { isObject, propertyOf } from '../scenarios/property';
import { MAX_DEPTH } from '../scenarios/redact';

const MAX_BODY = 64 * 1024;
const MAX_LEVELS = 20;
const ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,})$/i;
// A string, ended or not: brackets inside one open nothing.
const TEXT = /"(?:[^"\\]|\\[^])*(?:"|\\?$)/g;

export type Rule = Pick<NoiseRule, 'rule'> & { readonly by?: string | undefined };

// A key that is not there stringifies to undefined, which is neither before nor after anything,
// so the item keeps its place. A verdict depends on that.
const order = (a: unknown, b: unknown): number => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);

export const normalise = (value: unknown, rule?: Rule | null): unknown => {
  if (rule?.rule === 'any-id') {
    return typeof value === 'string' && ID.test(value) ? '<id>' : value;
  }
  if (rule?.rule !== 'sort' || !Array.isArray(value)) return value;
  const { by } = rule;
  const keyOf = (item: unknown): unknown => (by ? getPath(item, by) : item);
  // Not toSorted: with a key missing the order contradicts itself, and Node 26 then sorts otherwise.
  return [...value].sort((a: unknown, b: unknown) => order(keyOf(a), keyOf(b)));
};

// How deep a body nests, counted over its text so nothing recurses.
export const depthOf = (text: string): number =>
  [...text.replace(TEXT, '').matchAll(/[{}[\]]/g)].reduce(
    ({ depth, deepest }, [bracket]) => {
      const next = depth + (bracket === '{' || bracket === '[' ? 1 : -1);
      return { depth: next, deepest: Math.max(deepest, next) };
    },
    { depth: 0, deepest: 0 },
  ).deepest;

// A body deeper than MAX_DEPTH, or bigger than MAX_BODY, is not kept.
export const parseBody = (text: unknown): unknown => {
  if (typeof text !== 'string' || !text || text.length > MAX_BODY) return null;
  if (depthOf(text) > MAX_DEPTH) return null;
  const parsed = attempt(() => parseJson(text));
  return parsed.ok ? parsed.value : null;
};

export type Kept = Readonly<Record<string, unknown>>;

// One call the mock answered: method, path without its query, status and the two JSON bodies.
// Headers, cookies and addresses are never read.
export const keptCall = (entry: unknown): Kept => {
  if (entry === null || entry === undefined) {
    throw new TypeError('the journal holds an empty request');
  }
  const request = propertyOf(entry, 'request');
  const response = propertyOf(entry, 'response');
  const fault = propertyOf(response, 'fault');
  return {
    at: propertyOf(request, 'loggedDate') ?? 0,
    method: propertyOf(request, 'method') ?? '?',
    path: String(propertyOf(request, 'url') ?? '?').split('?')[0],
    status: propertyOf(response, 'status') ?? null,
    ...(fault ? { fault } : {}),
    request: parseBody(propertyOf(request, 'body')),
    response: parseBody(propertyOf(response, 'body')),
  };
};

export type Rules = ReadonlyMap<string, Rule>;

type Leaf = readonly [string, unknown];

type Place = {
  readonly rules: Rules;
  readonly at: string;
  readonly rule: Rule | null;
  readonly depth: number;
};

const fieldLeaves = ([name, item]: Leaf, place: Place): readonly Leaf[] => {
  const { rules, at, depth } = place;
  // A rule names a field at the top level only.
  const rule = at === '' ? (rules.get(name) ?? null) : null;
  if (rule?.rule === 'ignore') return [];
  return leaves(item, { rules, at: at ? `${at}.${name}` : name, rule, depth: depth + 1 });
};

const leaves = (value: unknown, place: Place): readonly Leaf[] => {
  const { rules, at, rule, depth } = place;
  if (depth > MAX_LEVELS) return [];
  const tidied = normalise(value, rule);
  if (Array.isArray(tidied)) {
    return tidied.flatMap((item: unknown, i) =>
      leaves(item, { rules, at: `${at}.${i}`, rule: null, depth: depth + 1 }),
    );
  }
  if (!isObject(tidied)) return [[at, tidied]];
  return Object.entries(tidied).flatMap((field) => fieldLeaves(field, place));
};

const leavesOf = (body: unknown, rules: Rules): ReadonlyMap<string, unknown> =>
  new Map(leaves(body, { rules, at: '', rule: null, depth: 0 }));

const show = (value: unknown): string =>
  (typeof value === 'string' ? JSON.stringify(value) : String(JSON.stringify(value))).slice(0, 40);

const statusOf = (call: unknown): unknown => {
  const fault = propertyOf(call, 'fault');
  return fault ? `fault ${String(fault)}` : propertyOf(call, 'status');
};

const shownStatus = (call: unknown): string =>
  String(propertyOf(call, 'fault') ?? propertyOf(call, 'status'));

// The same noise rules as compare: ignore drops a field, any-id and sort tidy its value.
export const differences = (mock: unknown, real: unknown, rules: Rules): readonly string[] => {
  const status =
    statusOf(mock) === statusOf(real)
      ? []
      : [`status mock ${shownStatus(mock)}, real ${shownStatus(real)}`];
  const a = leavesOf(propertyOf(mock, 'response'), rules);
  const b = leavesOf(propertyOf(real, 'response'), rules);
  const changed = [...a].flatMap(([path, value]) => {
    if (!b.has(path)) return [`${path} is only in the mock`];
    if (isDeepStrictEqual(value, b.get(path))) return [];
    return [`${path}: mock ${show(value)}, real ${show(b.get(path))}`];
  });
  const extra = [...b.keys()].filter((path) => !a.has(path));
  return [...status, ...changed, ...extra.map((path) => `${path} is only in the real API`)];
};
