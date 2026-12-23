// Outside reviewers: the entries after the first in a reviewer's list.
import { isRecord } from '../../kernel';
import type { Problem } from '../providers/validate';
import { ENTRY_KEYS, type Outside, type RoleName } from './table';

export type Entry = Readonly<Record<string, unknown>>;

export const OUTSIDE_MODEL = /^[\w.:/@+-]{1,100}$/;

export type Known = readonly string[] | undefined;

// What an entry is judged against: the providers there are, and the keys refused before it.
export type Context = { readonly known: Known; readonly refused: readonly string[] };

// A role that is not one, such as "doc-reviewer.x", is reported under a key inside doc-reviewer's,
// and has always counted against that entry.
export const isRefused = (key: string, refused: readonly string[]): boolean =>
  refused.some((other) => other.startsWith(`${key}.`));

export const providerProblem = (
  key: string,
  provider: unknown,
  known: Known,
): readonly Problem[] => {
  const at = `${key}.provider`;
  if (typeof provider !== 'string' || !provider) {
    return [{ key: at, message: 'must name a provider' }];
  }
  if (!known || known.includes(provider)) return [];
  const message = `${JSON.stringify(provider)} is not a provider. Known: ${known.join(', ')}`;
  return [{ key: at, message }];
};

export const unknownFields = (
  key: string,
  entry: Entry,
  allowed: { readonly fields: readonly string[]; readonly message: string },
): readonly Problem[] =>
  Object.keys(entry)
    .filter((field) => !allowed.fields.includes(field))
    .map((field) => ({ key: `${key}.${field}`, message: allowed.message }));

const entryProblems = (key: string, entry: Entry, known: Known): readonly Problem[] => {
  const { provider, model, required } = entry;
  const message = 'is not a setting of an outside reviewer. Use "provider", "model" and "required"';
  const problems = [
    ...unknownFields(key, entry, { fields: ENTRY_KEYS.outside, message }),
    ...providerProblem(key, provider, known),
  ];
  if (typeof model !== 'string' || !OUTSIDE_MODEL.test(model)) {
    const wanted =
      "must be the provider's model name, written in the role (letters, digits and . : / @ + - " +
      'only)';
    problems.push({ key: `${key}.model`, message: wanted });
  }
  if (required !== undefined && typeof required !== 'boolean') {
    problems.push({ key: `${key}.required`, message: 'must be true or false' });
  }
  return problems;
};

export type Outsiders = {
  readonly problems: readonly Problem[];
  readonly outside: readonly Outside[];
};

type Listed = { readonly role: RoleName; readonly key: string; readonly context: Context };

const oneOutside = (listed: Listed, extra: unknown, isRepeat: boolean): Outsiders => {
  if (!isRecord(extra)) {
    const message =
      'must be an object like {"provider": "ollama", "model": "llama3.1:8b", "required": true}';
    return { problems: [{ key: listed.key, message }], outside: [] };
  }
  const { provider, model, required } = extra;
  const problems = [...entryProblems(listed.key, extra, listed.context.known)];
  if (typeof provider !== 'string') return { problems, outside: [] };
  if (isRepeat) {
    const message = `${provider} is listed twice for ${listed.role}`;
    problems.push({ key: `${listed.key}.provider`, message });
  }
  const keys = [...listed.context.refused, ...problems.map(({ key }) => key)];
  if (typeof model !== 'string' || isRefused(listed.key, keys)) return { problems, outside: [] };
  const found = { role: listed.role, provider, model, required: required === true };
  return { problems, outside: [found] };
};

export const outsideOf = (
  role: RoleName,
  extras: readonly unknown[],
  context: Context,
): Outsiders => {
  const seen = new Set<string>();
  const results: Outsiders[] = [];
  for (const [at, extra] of extras.entries()) {
    const provider = isRecord(extra) ? extra['provider'] : undefined;
    const listed = { role, key: `roles.${role}.${at + 1}`, context };
    results.push(oneOutside(listed, extra, typeof provider === 'string' && seen.has(provider)));
    if (typeof provider === 'string') seen.add(provider);
  }
  return {
    problems: results.flatMap((result) => result.problems),
    outside: results.flatMap((result) => result.outside),
  };
};
