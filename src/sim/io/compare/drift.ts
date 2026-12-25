// `sim drift`: what the mocks answered in the last sealed run against what the real APIs answered
// in the last online run.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, parseJson, readOrDefault, sha256 } from '../../../kernel';
import { readJson } from '../../../kernel/io';
import { ppPath } from '../../../phase';
import { driftLines, type Line } from '../../compare/drift-lines';
import type { Manifest } from '../../environment/manifest-types';
import { SimRefusal } from '../../environment/refusal';
import { at, fieldsOf } from '../../environment/seal-fields';
import { propertyOf } from '../../scenarios/property';
import { loadManifest } from '../environment/manifest';

type RunRecord = {
  readonly record: unknown;
  // The scenarios of the run, as the record holds them.
  readonly scenarios: readonly unknown[];
};

const runsDir = (root: string): string => ppPath(root, 'runs', 'sim');

const scenariosOf = (record: unknown, online: boolean): readonly unknown[] | null => {
  const scenarios = propertyOf(record, 'scenarios');
  if (!record || !propertyOf(record, 'run') || !Array.isArray(scenarios)) return null;
  if (Boolean(propertyOf(record, 'online')) !== online) return null;
  return scenarios.some((scenario) => hasCalls(scenario)) ? scenarios : null;
};

const hasCalls = (scenario: unknown): unknown => {
  if (scenario === null || scenario === undefined) {
    throw new TypeError('a run record holds an empty scenario');
  }
  return propertyOf(scenario, 'calls');
};

const recordsIn = (root: string, online: boolean): readonly RunRecord[] => {
  // No runs yet: the caller says which one is missing.
  const names = readOrDefault(() => readdirSync(runsDir(root)), []);
  return names
    .filter((name) => name.endsWith('.json') && !name.startsWith('compare-'))
    .flatMap((name) => {
      const record = readJson(join(runsDir(root), name), null);
      const scenarios = scenariosOf(record, online);
      return scenarios ? [{ record, scenarios }] : [];
    });
};

const lastRun = (root: string, online: boolean): RunRecord | null => {
  const taken = recordsIn(root, online).filter(
    ({ record }) => online || at(record, 'seal', 'end', 'sealed') === true,
  );
  const when = ({ record }: RunRecord): string => String(propertyOf(record, 'at'));
  return taken.toSorted((a, b) => when(a).localeCompare(when(b))).at(-1) ?? null;
};

type ApiCalls = { readonly scenario: string; readonly api: string; readonly calls: unknown };

const keptFor = (root: string, { record }: RunRecord, asked: ApiCalls): unknown => {
  const { scenario, api, calls } = asked;
  const run = propertyOf(record, 'run');
  if (typeof run !== 'string') throw new TypeError('the run of a record is not a name');
  const file = join(ppPath(root, 'cache', 'sim'), run, scenario, `calls-${api}.json`);
  const read = attempt(() => readFileSync(file, 'utf8'));
  const what = `what the ${api} mock answered in ${scenario}`;
  if (!read.ok) {
    throw new SimRefusal(
      `${what} is missing from .phaseproof/cache/sim/ for run ${run}. Run it again`,
    );
  }
  if (sha256(read.value) !== propertyOf(calls, 'hash')) {
    throw new SimRefusal(
      `${what} does not match the hash in the record of run ${run}, so it was changed after ` +
        'the run. Run it again',
    );
  }
  return parseJson(read.value);
};

type Both = {
  readonly root: string;
  readonly manifest: Manifest;
  readonly sealed: RunRecord;
  readonly online: RunRecord;
};

type Twin = { readonly name: string; readonly calls: unknown };

const apiLines = (both: Both, { name, calls }: Twin, [api, mine]: [string, unknown]) => {
  const theirs = propertyOf(calls, api);
  if (mine === null) throw new TypeError('a run record holds an empty list of calls');
  const error = propertyOf(mine, 'error');
  if (error || !theirs || propertyOf(theirs, 'error')) {
    const why = error ?? propertyOf(theirs, 'error') ?? 'the sealed run has no record of this mock';
    return [{ same: false, text: `${name}  ${api}: not compared: ${String(why)}` }];
  }
  const { root, sealed, online, manifest } = both;
  const compared = {
    scenario: name,
    api,
    sealed: keptFor(root, sealed, { scenario: name, api, calls: theirs }),
    online: keptFor(root, online, { scenario: name, api, calls: mine }),
  };
  return driftLines(compared, manifest.noise ?? []);
};

type Lines = { readonly lines: readonly Line[]; readonly missing: readonly string[] };

const scenarioLines = (both: Both, scenario: unknown): Lines => {
  const name = String(propertyOf(scenario, 'name'));
  const twin = both.sealed.scenarios.find(
    (other) => propertyOf(other, 'name') === propertyOf(scenario, 'name'),
  );
  const calls = propertyOf(twin, 'calls');
  if (!calls) return { lines: [], missing: [name] };
  const made = Object.entries(fieldsOf(propertyOf(scenario, 'calls')));
  return { lines: made.flatMap((each) => apiLines(both, { name, calls }, each)), missing: [] };
};

const shortOf = (record: unknown, ...path: readonly string[]): string =>
  String(at(record, ...path)).slice(0, path.length > 1 ? 8 : 12);

const otherCode = (sealed: unknown, online: unknown): string | null => {
  const isSame =
    propertyOf(sealed, 'commit') === propertyOf(online, 'commit') &&
    at(sealed, 'sim', 'after') === at(online, 'sim', 'after');
  if (isSame) return null;
  return (
    `note: the two runs are not of the same code: the sealed run was at commit ` +
    `${shortOf(sealed, 'commit')} with sim/ ${shortOf(sealed, 'sim', 'after')}, the online run ` +
    `at commit ${shortOf(online, 'commit')} with sim/ ${shortOf(online, 'sim', 'after')}. A ` +
    'difference may come from that and not from the API'
  );
};

const bothRuns = (root: string): Both => {
  const manifest = loadManifest(root);
  const sealed = lastRun(root, false);
  const online = lastRun(root, true);
  if (!sealed) {
    throw new SimRefusal(
      'no sealed run with a mocked API is recorded. Run phaseproof sim run first',
    );
  }
  if (!online) {
    throw new SimRefusal(
      'no online run is recorded. The owner types phaseproof sim run --online [scenario...] ' +
        'in a terminal, with the same scenarios, then this again',
    );
  }
  return { root, manifest, sealed, online };
};

const report = (both: Both, { lines, missing }: Lines, out: (line: string) => void): void => {
  const [sealed, online] = [both.sealed.record, both.online.record];
  const runs = [propertyOf(sealed, 'run'), propertyOf(online, 'run')].map(String);
  out(`drift: sealed run ${runs[0]} against online run ${runs[1]}`);
  const note = otherCode(sealed, online);
  if (note) out(note);
  for (const line of lines) out(`  ${line.text}`);
  if (missing.length) {
    out(`not compared (the last sealed run did not run them): ${missing.join(', ')}`);
  }
  const bad = lines.filter((line) => !line.same).length;
  out(
    `${lines.length} call${lines.length === 1 ? '' : 's'} compared, ${bad} differ. Nothing was ` +
      'changed: if the real API is right, update the mock in sim/ and the owner approves again.',
  );
};

export const simDrift = (
  root: string,
  args: readonly string[],
  out: (line: string) => void,
): void => {
  if (args.length) throw new SimRefusal('usage: phaseproof sim drift');
  const both = bothRuns(root);
  const made = both.online.scenarios
    .filter((scenario) => hasCalls(scenario))
    .map((scenario) => scenarioLines(both, scenario));
  const lines = made.flatMap((each) => each.lines);
  const missing = made.flatMap((each) => each.missing);
  report(both, { lines, missing }, out);
};
