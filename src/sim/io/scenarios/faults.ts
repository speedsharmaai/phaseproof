// The faults of one run: applied by a step, undone by a step or by the cleanup.
import { randomUUID } from 'node:crypto';
import { setField } from '../../../kernel';
import { sealedNetwork } from '../../environment/compose';
import { tail } from '../../environment/docker-client';
import type { Manifest } from '../../environment/manifest-types';
import { faultMapping } from '../../scenarios/fault-mapping';
import {
  dockerArgs,
  FaultError,
  startedBy,
  UNDO,
  type Fault,
  type FaultEntry,
} from '../../scenarios/fault-types';
import type { Machine } from '../environment/machine';
import { projectName } from '../environment/project';
import { aliasesOf, askMock, containerOf, reconnect, type Simulated } from './fault-docker';
import { createLedger, type Ledger } from './fault-ledger';

export type FaultStep = {
  readonly action: string;
  readonly service?: unknown;
  readonly api?: string;
  readonly path?: unknown;
  readonly method?: unknown;
  readonly status?: unknown;
  readonly ms?: unknown;
  readonly json?: unknown;
};

export type Faults = {
  // The scenario being played, noted on each fault it makes.
  readonly play: (scenario: string) => void;
  readonly playing: () => string;
  readonly log: readonly FaultEntry[];
  readonly active: () => readonly Fault[];
  readonly apply: (step: FaultStep) => object;
  // In reverse order. Answers what could not be undone; those stay on until `sim down`.
  readonly undoAll: (by: string) => readonly string[];
};

type Faulting = Simulated & {
  readonly ledger: Ledger;
  readonly playing: () => string;
};

const undoMapping = (run: Faulting, { api = '', mapping }: Fault): string | null => {
  const code = askMock(run, { api, method: 'DELETE', path: `mappings/${mapping}` });
  if (code === '200' || code === '404') return null;
  return `the ${api} mock did not remove the fault (answered ${code})`;
};

// Answers why it could not be undone, or null. A container that no longer exists has nothing left
// to undo.
const undoOne = (run: Faulting, fault: Fault): string | null => {
  if (fault.mapping) return undoMapping(run, fault);
  const service = String(fault.service);
  const id = containerOf(run, service);
  if (!id) return null;
  if (fault.action === 'disconnect') {
    return reconnect(run, { service, id, aliases: fault.aliases ?? [] });
  }
  const undo = UNDO[fault.action] ?? '';
  const result = run.machine.docker.sync(dockerArgs(undo, id));
  if (result.status === 0) return null;
  return `docker could not ${undo} ${service}: ${tail(result.stderr, 2)}`;
};

const undone = (run: Faulting, fault: Fault, by: string): void => {
  const bad = undoOne(run, fault);
  if (bad) throw new FaultError('undo', bad);
  run.ledger.end(fault, by);
};

type Aimed = { readonly service: string; readonly id: string };

const aimAt = (run: Faulting, step: FaultStep): Aimed => {
  const service = String(step.service).trim();
  if (!Object.hasOwn(run.manifest.services, service)) {
    const named = service.slice(0, 60);
    throw new FaultError('service', `${named} is not a service of this simulation`);
  }
  const id = containerOf(run, service);
  if (!id) throw new FaultError('service', `${service} has no container`);
  return { service, id };
};

const startOnService = (run: Faulting, action: string, { service, id }: Aimed): void => {
  const cut = action === 'disconnect';
  const aliases = cut ? { aliases: aliasesOf(run, id) } : {};
  const fault = run.ledger.begin({ action, service, ...aliases }, run.playing());
  const args = cut
    ? ['network', 'disconnect', sealedNetwork(run.project), id]
    : dockerArgs(action, id);
  const result = run.machine.docker.sync(args);
  if (result.status === 0) return;
  run.ledger.drop(fault);
  const said = tail(result.stderr, 2);
  throw new FaultError('docker', `docker could not ${action} ${service}: ${said}`);
};

const onService = (run: Faulting, step: FaultStep): object => {
  const aimed = aimAt(run, step);
  const { action } = step;
  const { service } = aimed;
  const was = run.ledger.active().find((fault) => fault.service === service);
  const start = startedBy(action);
  if (start) {
    if (was?.action !== start) {
      throw new FaultError(
        'order',
        `${action} undoes a ${start} of the same service made earlier in this run, and there ` +
          'is none',
      );
    }
    undone(run, was, 'step');
    return { action, service };
  }
  if (was) throw new FaultError('order', `${service} already has a ${was.action} fault active`);
  startOnService(run, action, aimed);
  return { action, service };
};

const onMock = (run: Faulting, step: FaultStep): object => {
  const { action, api = '', path } = step;
  if (action === 'restore') {
    const mine = run.ledger.active().filter((fault) => fault.api === step.api);
    for (const fault of [...mine].reverse()) undone(run, fault, 'step');
    return { action, api: step.api };
  }
  const id = randomUUID();
  const mapping = faultMapping(id, step);
  const fault = run.ledger.begin({ action, api, mapping: id }, run.playing());
  const code = askMock(run, { api, method: 'POST', path: 'mappings', body: mapping });
  if (code !== '201') {
    run.ledger.drop(fault);
    throw new FaultError('mock', `the ${api} mock did not accept the fault (answered ${code})`);
  }
  return { action, api, path };
};

export type FaultContext = {
  readonly machine: Machine;
  readonly manifest: Manifest;
  readonly online?: boolean;
};

export const createFaults = ({ machine, manifest, online }: FaultContext): Faults => {
  const now = { scenario: '' };
  const playing = (): string => now.scenario;
  const run: Faulting = {
    machine,
    manifest,
    project: projectName(machine.root),
    ledger: createLedger(machine.root),
    playing,
  };
  return {
    play: (scenario) => setField(now, 'scenario', scenario),
    playing,
    log: run.ledger.log,
    active: () => run.ledger.active().map((fault) => ({ ...fault })),
    apply: (step) => {
      if (online) {
        throw new FaultError(
          'online',
          'a fault does not run with the network on: the containers are not sealed and the ' +
            'mocks are not in use',
        );
      }
      return step.service !== undefined ? onService(run, step) : onMock(run, step);
    },
    undoAll: (by) =>
      [...run.ledger.active()].reverse().flatMap((fault) => {
        const bad = undoOne(run, fault);
        if (bad) return [bad];
        run.ledger.end(fault, by);
        return [];
      }),
  };
};
