// The noise rules of sim.json. A rule names one scenario, one capture and one field: a wildcard, a
// whole capture or a path is not a field.
import { isRecord } from '../../kernel';
import { problem, type Problem } from './manifest-types';

const RULES: readonly unknown[] = ['ignore', 'any-id', 'sort'];
const FIELD = /^[A-Za-z][A-Za-z0-9_]{0,30}$/;
const EXACT = /^[a-z0-9][a-z0-9-]{0,60}$/;
const KEYS = ['scenario', 'capture', 'field', 'rule', 'by'];
const MAX_RULES = 100;

type Rule = Readonly<Record<string, unknown>>;

const isShaped = (rule: unknown): rule is Rule =>
  isRecord(rule) && Object.keys(rule).every((key) => KEYS.includes(key));

const targetOf = (rule: Rule): string => `${rule['scenario']}/${rule['capture']}/${rule['field']}`;

const nameProblems = (rule: Rule, at: string): readonly Problem[] =>
  ['scenario', 'capture'].flatMap((key) => {
    const value = rule[key];
    if (typeof value === 'string' && EXACT.test(value)) return [];
    const message = `must name one ${key} exactly: no wildcard, no list, no empty value`;
    return [problem(`${at}.${key}`, message)];
  });

const fieldProblems = (rule: Rule, at: string): readonly Problem[] => {
  const field = rule['field'];
  if (typeof field === 'string' && FIELD.test(field)) return [];
  const message =
    'must name one field exactly: no wildcard, no path, no empty value, and never the whole capture';
  return [problem(`${at}.field`, message)];
};

const sortProblems = (rule: Rule, at: string): readonly Problem[] => {
  const by = rule['by'];
  const isSortField = rule['rule'] === 'sort' && typeof by === 'string' && FIELD.test(by);
  if (by === undefined || isSortField) return [];
  return [problem(`${at}.by`, 'is only for the sort rule and must be one field name')];
};

// `first` is the index of an earlier rule for the same field, or -1.
const ruleProblems = (rule: Rule, at: string, first: number): readonly Problem[] => [
  ...nameProblems(rule, at),
  ...fieldProblems(rule, at),
  ...(first === -1
    ? []
    : [
        problem(
          at,
          `names the same scenario, capture and field as noise.${first}: one rule each, so ` +
            'the first does not silently win',
        ),
      ]),
  ...(RULES.includes(rule['rule'])
    ? []
    : [problem(`${at}.rule`, `must be one of ${RULES.join(', ')}`)]),
  ...sortProblems(rule, at),
];

export const noiseProblems = (noise: unknown): readonly Problem[] => {
  if (!Array.isArray(noise) || noise.length > MAX_RULES) {
    return [problem('noise', `must be a list of at most ${MAX_RULES} rules`)];
  }
  const rules: readonly unknown[] = noise;
  const targets = rules.map((rule) => (isShaped(rule) ? targetOf(rule) : null));
  return rules.flatMap((rule, index) => {
    const at = `noise.${index}`;
    if (!isShaped(rule)) {
      return [problem(at, 'must be an object with scenario, capture, field and rule')];
    }
    const first = targets.indexOf(targetOf(rule));
    return ruleProblems(rule, at, first < index ? first : -1);
  });
};
