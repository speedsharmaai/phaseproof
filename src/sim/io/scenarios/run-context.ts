// What the scenarios of one run are played with.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { isRecord, makeRedactor } from '../../../kernel';
import { propertyOf } from '../../scenarios/property';
import { SECRET_KEY } from '../../scenarios/redact';
import type { Entry } from '../browser/collect';
import { runBrowser, type BrowserStep } from '../browser/step';
import type { Step, StepContext } from './context';
import { createFaults, type Faults, type FaultStep } from './faults';
import { cacheDir } from './run-env';
import type { Plan } from './run-plan';
import type { BrowserRun, Started } from './run-up';

export type Playable = {
  readonly context: StepContext;
  readonly faults: Faults;
  // What the browser steps left, in the order they left it.
  readonly evidence: readonly Entry[];
};

const MIN_SECRET = 6;

// The keys the compose file gives the services, which no record may show.
const secretsIn = (rendered: Readonly<Record<string, unknown>>): readonly string[] => {
  const services = rendered['services'];
  if (!isRecord(services)) throw new TypeError('the rendered compose file lists no services');
  const values = Object.values(services).flatMap((service) => {
    if (service === null) throw new TypeError('the rendered compose file has an empty service');
    return Object.entries(Object(propertyOf(service, 'environment') ?? {})).flatMap(
      ([key, value]) =>
        SECRET_KEY.test(key) && typeof value === 'string' && value.length >= MIN_SECRET
          ? [value]
          : [],
    );
  });
  return [...new Set(values)];
};

// A service with no published port has no way in, which the step that asks for it says.
const portsOf = (door: Readonly<Record<string, unknown>>): StepContext['door'] =>
  Object.fromEntries(
    Object.entries(door).flatMap(([service, port]) =>
      typeof port === 'string' || typeof port === 'number' ? [[service, port]] : [],
    ),
  );

const isFaultStep = (step: Step): step is Step & FaultStep => typeof step['action'] === 'string';

const isBrowserStep = (step: Step): step is Step & BrowserStep =>
  typeof step['test'] === 'string' &&
  (step['viewport'] === undefined || typeof step['viewport'] === 'string') &&
  (step['timeout'] === undefined || typeof step['timeout'] === 'number');

type Place = {
  readonly plan: Plan;
  readonly browser: BrowserRun | null;
  readonly base: Omit<StepContext, 'browser'>;
  // Takes what a browser run left.
  readonly evidence: Entry[];
};

const browserStep = ({ plan, browser, base, evidence }: Place): StepContext['browser'] => {
  const counter = { runs: 0 };
  return async (step, at) => {
    if (!browser || !isBrowserStep(step)) {
      throw new TypeError('this run has no browser for the step');
    }
    const { spec, image } = browser;
    return runBrowser(
      {
        machine: plan.machine,
        listed: plan.manifest.door,
        door: base.door,
        dir: base.dir,
        spec,
        image,
        references: plan.options.references ?? null,
        hide: base.hide,
        at,
        nextRun: () => {
          const run = counter.runs;
          Object.assign(counter, { runs: run + 1 });
          return run;
        },
        keep: (entries) => void evidence.push(...entries),
      },
      step,
    );
  };
};

const faultsFor = (faults: Faults): StepContext['faults'] => ({
  ...faults,
  apply: (step) => {
    if (!isFaultStep(step)) throw new TypeError('the fault step names no action');
    return faults.apply(step);
  },
});

export const playable = (plan: Plan, { up }: Started, browser: BrowserRun | null): Playable => {
  const { machine, manifest, options, env, scenarios, runId } = plan;
  const faults = createFaults({ machine, manifest, online: Boolean(options.online) });
  const sources = { manifest, scenarios: scenarios.map(({ scenario }) => scenario) };
  const secrets = secretsIn(up.rendered);
  const dir = join(cacheDir(machine.root), runId);
  const hide = makeRedactor(env.secretsOf(machine.root, sources)).text;
  mkdirSync(dir, { recursive: true });
  const evidence: Entry[] = [];
  const base = {
    machine,
    manifest,
    file: up.file,
    door: portsOf(up.door),
    secrets,
    dir,
    hide,
    faults: faultsFor(faults),
  };
  const context = { ...base, browser: browserStep({ plan, browser, base, evidence }) };
  return { context, faults, evidence };
};
