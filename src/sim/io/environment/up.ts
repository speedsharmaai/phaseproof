// `sim up`: each step of bringing a simulation up, in order, with the cleanup registered first.
import { randomBytes } from 'node:crypto';
import { doorSpec } from '../../environment/compose';
import { DockerError } from '../../environment/docker-client';
import type { Manifest } from '../../environment/manifest-types';
import { refuse, SimRefusal } from '../../environment/refusal';
import type { Fields } from '../../environment/seal-fields';
import { containerIds } from './inspect';
import { loadOrRefuse } from './load';
import type { Machine } from './machine';
import { projectName } from './project';
import { markInterrupted, removeComposeFiles } from './records';
import { teardown } from './teardown';
import { fail, type Up, type UpOptions } from './up-context';
import { createContainers, sealBeforeStart } from './up-create';
import { announce, findDoor, proveSeal } from './up-finish';
import { pullProbeImage, renderModel, writeModel } from './up-model';
import { openJournal } from './up-record';
import { startAndWait } from './up-start';

const DAEMON_TIMEOUT_MS = 30_000;
const DEFAULT_SECONDS = 120;

export type Simulation = {
  readonly project: string;
  readonly file: string;
  readonly rendered: Fields;
  readonly manifest: Manifest;
  readonly door: Readonly<Record<string, unknown>>;
  readonly probe: Readonly<Record<string, string>> | null;
};

const requireDaemon = ({ docker }: Machine): void => {
  try {
    const daemon = docker.sync(['version', '--format', '{{.Server.Version}}'], DAEMON_TIMEOUT_MS);
    if (daemon.status !== 0) {
      refuse(
        'Docker is installed but the daemon is not answering. Start Docker Desktop or the ' +
          'docker service, then run this again',
      );
    }
  } catch (error) {
    if (error instanceof DockerError) refuse(error.message);
    throw error;
  }
};

const prepare = (machine: Machine, out: Up['out'], options: UpOptions): Up => {
  const manifest = loadOrRefuse(machine.root);
  const project = projectName(machine.root);
  requireDaemon(machine);
  if (containerIds(machine, project).length) {
    refuse(
      `a simulation of this project already exists (compose project ${project}). Run ` +
        'phaseproof sim down first',
    );
  }
  removeComposeFiles(machine.root);
  const run = options.run ?? `up-${randomBytes(4).toString('hex')}`;
  const journal = openJournal(machine.root, project, run);
  journal.save();
  return {
    machine,
    out,
    options,
    manifest,
    project,
    door: doorSpec(manifest.door),
    seconds: Math.round(manifest.timeoutSeconds ?? DEFAULT_SECONDS),
    abort: new AbortController(),
    journal,
  };
};

// Returns the function that takes the cleanup steps back.
const registerCleanup = ({ machine, project, abort, journal }: Up): (() => void) => {
  const { root, stopper } = machine;
  const { run } = journal.record();
  const undo = [
    stopper.on('keys', () => removeComposeFiles(root)),
    stopper.on('abort', () => abort.abort()),
    stopper.on('stamp', () => markInterrupted(root, run)),
    stopper.on('teardown', () => {
      teardown(machine, project);
      return containerIds(machine, project).length;
    }),
  ];
  return () => {
    for (const takeBack of undo) takeBack();
  };
};

const bringUp = async (up: Up, startedAt: number): Promise<Simulation> => {
  await pullProbeImage(up);
  const rendered = await renderModel(up);
  const file = writeModel(up.machine.root, rendered);
  await createContainers(up, file);
  sealBeforeStart(up);
  await startAndWait(up, file);
  const running = findDoor(up);
  if (!up.options.online) await proveSeal(up, running.hostPort);
  up.journal.save();
  announce(up, running, startedAt);
  const { project, manifest } = up;
  const { door } = running;
  return { project, file, rendered, manifest, door, probe: up.journal.record().probe };
};

export const simUp = async (
  machine: Machine,
  out: Up['out'],
  options: UpOptions = {},
): Promise<Simulation> => {
  const up = prepare(machine, out, options);
  const startedAt = Date.now();
  const stop = registerCleanup(up);
  try {
    return await bringUp(up, startedAt);
  } catch (error) {
    await machine.stopper.checkpoint();
    if (error instanceof DockerError) fail(up, error.message);
    if (!(error instanceof SimRefusal)) teardown(machine, up.project);
    throw error;
  } finally {
    await machine.stopper.checkpoint();
    stop();
    await machine.stopper.checkpoint();
  }
};
