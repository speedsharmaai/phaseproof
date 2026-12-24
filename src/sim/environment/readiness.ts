// Is the simulation up? The first service that will never be, and the first still on its way.
import { DOOR, type Manifest } from './manifest-types';
import { at } from './seal-fields';
import { serviceOf } from './seal';

export type Problem = { readonly service: string; readonly why: string; readonly id: unknown };
export type Waiting = { readonly service: string; readonly state: unknown; readonly id: unknown };

type Verdict =
  | { readonly kind: 'ready' }
  | ({ readonly kind: 'fatal' } & Problem)
  | ({ readonly kind: 'waiting' } & Waiting);

export type Readiness = { readonly fatal: Problem | null; readonly waiting: Waiting | null };

const READY: Verdict = { kind: 'ready' };

type Service = { readonly service: string; readonly health: unknown; readonly box: unknown };

const stopped = ({ service, box }: Service, why: string): Verdict => ({
  kind: 'fatal',
  service,
  why,
  id: at(box, 'Id'),
});

const waits = ({ service, box }: Service, state: unknown): Verdict => ({
  kind: 'waiting',
  service,
  state,
  id: at(box, 'Id'),
});

const jobVerdict = (one: Service): Verdict => {
  const state = at(one.box, 'State', 'Status');
  const code = at(one.box, 'State', 'ExitCode');
  if (state !== 'exited') return waits(one, state);
  return code === 0 ? READY : stopped(one, `exited with code ${code}`);
};

const serverVerdict = (one: Service): Verdict => {
  const state = at(one.box, 'State', 'Status');
  if (state === 'exited' || state === 'dead') {
    return stopped(one, `stopped with exit code ${at(one.box, 'State', 'ExitCode')}`);
  }
  if (!at(one.box, 'State', 'Health')) {
    if (state !== 'running') return waits(one, state);
    return stopped(
      one,
      'has no health check in its compose definition, but sim.json says it has one',
    );
  }
  const health = at(one.box, 'State', 'Health', 'Status');
  return health === 'healthy' ? READY : waits(one, health);
};

const verdictOf = (one: Service): Verdict => {
  if (!one.box) return stopped(one, 'was not created by docker compose');
  return one.health === 'exit0' ? jobVerdict(one) : serverVerdict(one);
};

export const readiness = (manifest: Manifest, containers: readonly unknown[]): Readiness => {
  const boxes = new Map(containers.map((box) => [serviceOf(box), box]));
  const listed = Object.entries(manifest.services).map(([service, v]) => [service, v.health]);
  const verdicts = [...listed, [DOOR, 'healthcheck']].map(([service = '', health]) =>
    verdictOf({ service, health, box: boxes.get(service) }),
  );
  return {
    fatal: verdicts.find((verdict) => verdict.kind === 'fatal') ?? null,
    waiting: verdicts.find((verdict) => verdict.kind === 'waiting') ?? null,
  };
};
