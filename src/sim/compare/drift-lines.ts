// Each call of the sealed run paired with the same call of the online run: method, path with ids
// left out, n-th time. One line each.
import type { NoiseRule } from '../environment/manifest-types';
import { propertyOf } from '../scenarios/property';
import { differences, type Rules } from './calls';

const MAX_SHOWN = 10;
const IN_PATH = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{24,}/gi;

export type Line = { readonly same: boolean; readonly text: string };

const keyOf = (call: unknown): string => {
  const path = propertyOf(call, 'path');
  if (typeof path !== 'string') throw new TypeError('a kept call has no path');
  return `${String(propertyOf(call, 'method')).toUpperCase()} ${path.replace(IN_PATH, '<id>')}`;
};

const listOf = (calls: unknown): readonly unknown[] => {
  if (Array.isArray(calls)) return calls;
  throw new TypeError('the kept calls are not a list');
};

const group = (calls: unknown): ReadonlyMap<string, readonly unknown[]> => {
  const by = new Map<string, unknown[]>();
  for (const call of listOf(calls)) {
    const key = keyOf(call);
    const held = by.get(key);
    if (held) held.push(call);
    else by.set(key, [call]);
  }
  return by;
};

type Pair = { readonly mine: unknown; readonly theirs: unknown; readonly rules: Rules };

const lineOf = (label: string, { mine, theirs, rules }: Pair): Line => {
  if (!theirs) {
    return {
      same: false,
      text: `${label}: differs: the sealed run made this call and the online run did not`,
    };
  }
  if (!mine) {
    return {
      same: false,
      text: `${label}: differs: the online run made this call and the sealed run did not`,
    };
  }
  const found = differences(mine, theirs, rules);
  const more = found.length > MAX_SHOWN ? ` (and ${found.length - MAX_SHOWN} more)` : '';
  const said = found.length ? `differs: ${found.slice(0, MAX_SHOWN).join('; ')}${more}` : 'same';
  return { same: !found.length, text: `${label}: ${said}` };
};

export type Compared = {
  readonly scenario: string;
  readonly api: string;
  readonly sealed: unknown;
  readonly online: unknown;
};

// A rule whose capture is the API's name, in its own scenario, applies to the answer's body.
export const driftLines = (
  { scenario, api, sealed, online }: Compared,
  noise: readonly NoiseRule[],
): readonly Line[] => {
  const rules = new Map(
    noise
      .filter((rule) => rule.scenario === scenario && rule.capture === api)
      .map((rule) => [rule.field, rule]),
  );
  const [a, b] = [group(sealed), group(online)];
  return [...new Set([...a.keys(), ...b.keys()])].flatMap((key) => {
    const [mine, theirs] = [a.get(key) ?? [], b.get(key) ?? []];
    const label = `${scenario}  ${api}  ${key}`;
    return Array.from({ length: Math.max(mine.length, theirs.length) }, (_, i) =>
      lineOf(label, { mine: mine[i], theirs: theirs[i], rules }),
    );
  });
};
