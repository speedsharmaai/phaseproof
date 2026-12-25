// One scenario: its steps until one fails, the faults undone, then its cleanup steps.
import type { Captures } from '../../scenarios/fill';
import { StepFail } from '../../scenarios/step-fail';
import type { Step, StepContext } from './context';
import { keyOf, marks } from './receive';
import { go, say, store, type Stepped, type Result, type Scene } from './step-record';

const NOTE = 'Note where each topic ends.';
const UNDO = 'Undo every fault the scenario left active.';

export type Scenario = {
  readonly steps: readonly Step[];
  readonly cleanup?: readonly Step[] | undefined;
};

export type Played = {
  readonly name: string;
  readonly ok: boolean;
  readonly steps: readonly Result[];
  readonly faults?: readonly object[];
};

type Sofar = { readonly results: readonly Result[]; readonly captures: Captures };

type Phase = {
  readonly prefix: 'step' | 'cleanup';
  readonly offset: number;
  // The steps of a scenario stop at the first that fails; cleanup steps all run.
  readonly isStrict: boolean;
};

const goAll = async (
  scene: Scene,
  steps: readonly Step[],
  { sofar, phase }: { readonly sofar: Sofar; readonly phase: Phase },
): Promise<Sofar> => {
  const played: Stepped[] = [];
  const captured = (): Captures => played.at(-1)?.captures ?? sofar.captures;
  for (const [i, step] of steps.entries()) {
    const label = `${phase.prefix}-${i + 1}`;
    const place = { label, n: phase.offset + i + 1, captures: captured() };
    const done = await go(scene, step, place);
    played.push(done);
    if (phase.isStrict && !done.result.ok) break;
  }
  const results = [...sofar.results, ...played.map((done) => done.result)];
  return { results, captures: captured() };
};

// Faults end with the steps, before the cleanup steps look at the system.
const endFaults = (scene: Scene, n: number): Result | null => {
  const { faults } = scene.context;
  const active = faults.active().length;
  if (!active) return null;
  const left = faults.undoAll('cleanup');
  const label = `faults-${n}`;
  const isUndone = !left.length;
  const hash = store(scene, label, {
    kind: 'fault',
    says: UNDO,
    ok: isUndone,
    ...(isUndone ? {} : { why: 'undo', detail: left.join('; ') }),
  });
  const many = active === 1 ? ' was' : 's were';
  const were = active === 1 ? 'was' : 'were';
  say(
    scene,
    isUndone
      ? `  ok   faults. ${active} fault${many} still active after the steps and ${were} undone`
      : `  FAIL faults. ${left.join('; ')}`,
  );
  return {
    n,
    label,
    kind: 'fault',
    says: UNDO,
    ok: isUndone,
    ms: 0,
    at: new Date().toISOString(),
    hash,
    ...(isUndone ? {} : { why: 'undo' }),
  };
};

// Before the first step: where every partition of every topic its receive steps read ends.
const noteEnds = async (scene: Scene, steps: readonly Step[]) => {
  const context = { ...scene.context, at: { scenario: scene.name, label: 'start' } };
  const asked = steps.filter((step) => step['kind'] === 'receive');
  const topics = new Map(asked.toReversed().map((step) => [keyOf(step), step]));
  const ends: [string, Awaited<ReturnType<typeof marks>>][] = [];
  for (const key of new Set(asked.map(keyOf))) {
    ends.push([key, await marks(context, { ...topics.get(key) })]);
  }
  return Object.fromEntries(ends);
};

const notStarted = (scene: Scene, failed: StepFail): Played => {
  const record = { kind: 'receive', says: NOTE, ok: false };
  const detail = { why: failed.why, detail: failed.message, seen: null, capture: null };
  const hash = store(scene, 'start', { ...record, ...detail });
  say(scene, `  FAIL start. ${failed.message}`);
  const at = new Date().toISOString();
  const result = { n: 0, label: 'start', ...record, ms: 0, at, hash, why: failed.why };
  return { name: scene.name, ok: false, steps: [result] };
};

const played = async (scene: Scene, scenario: Scenario): Promise<readonly Result[]> => {
  const captures: Captures = Object.create(null);
  const main = await goAll(scene, scenario.steps, {
    sofar: { results: [], captures },
    phase: { prefix: 'step', offset: 0, isStrict: true },
  });
  const ended = endFaults(scene, main.results.length + 1);
  const results = ended ? [...main.results, ended] : main.results;
  const all = await goAll(scene, scenario.cleanup ?? [], {
    sofar: { results, captures: main.captures },
    phase: { prefix: 'cleanup', offset: scenario.steps.length, isStrict: false },
  });
  return all.results;
};

// What the record keeps of a fault: all but its number and the scenario it is already under.
const withoutOrigin = (entry: object): object =>
  Object.fromEntries(Object.entries(entry).filter(([key]) => key !== 'id' && key !== 'scenario'));

const faultsOf = ({ context, name }: Scene): readonly object[] =>
  context.faults.log.filter((entry) => entry.scenario === name).map(withoutOrigin);

// Whatever a step threw, no fault stays on.
const playedThenUndone = async (scene: Scene, scenario: Scenario): Promise<readonly Result[]> => {
  const { faults } = scene.context;
  faults.play(scene.name);
  try {
    return await played(scene, scenario);
  } finally {
    faults.undoAll('error');
  }
};

const playedFrom = async (scene: Scene, scenario: Scenario): Promise<Played> => {
  const steps = await playedThenUndone(scene, scenario);
  // Read after the last undo, so the record says how each fault ended.
  const made = faultsOf(scene);
  const ok = steps.every((result) => result.ok);
  return { name: scene.name, ok, steps, ...(made.length ? { faults: made } : {}) };
};

export const runScenario = async (
  context: StepContext,
  { name, scenario }: { readonly name: string; readonly scenario: Scenario },
  out: (line: string) => void,
): Promise<Played> => {
  const scene = { context, name, out };
  const steps = [...scenario.steps, ...(scenario.cleanup ?? [])];
  try {
    const ends = await noteEnds(scene, steps);
    return await playedFrom({ ...scene, context: { ...context, ends } }, scenario);
  } catch (error) {
    if (!(error instanceof StepFail)) throw error;
    return notStarted(scene, error);
  }
};
