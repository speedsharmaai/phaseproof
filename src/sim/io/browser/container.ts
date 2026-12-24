// Where a test file runs: in its own container on the sealed network, or on the host.
import { join } from 'node:path';
import { BROWSER_DIR, BrowserFail, type BrowserSpec } from '../../browser/spec';
import { mountProblem } from '../../browser/mount';
import { doorSpec, sealedNetwork } from '../../environment/compose';
import { tail, type DockerResult } from '../../environment/docker-client';
import type { Manifest } from '../../environment/manifest-types';
import type { SealReason } from '../../environment/seal';
import { at } from '../../environment/seal-fields';
import { judgeNow } from '../environment/inspect';
import type { Machine } from '../environment/machine';
import { runProgram } from '../environment/program';
import { projectName } from '../environment/project';
import type { BuiltImage } from './image';

export const MAX_LOG = 4 * 1024 * 1024;

export type Ran = {
  readonly status: number;
  readonly cut: DockerResult['cut'];
  readonly log: string;
};

export type Launch = {
  readonly machine: Machine;
  // The door as sim.json lists it, which the seal is judged against.
  readonly listed: Manifest['door'];
  readonly raw: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly seconds: number;
};

type Boxed = Launch & {
  readonly image: BuiltImage;
  // The number of this browser run in the project, which names its container.
  readonly run: number;
  readonly refsIn: string | null;
};

const ranOf = ({ status, cut, stdout, stderr }: DockerResult): Ran => ({
  status,
  cut,
  log: `${stdout}\n${stderr}`,
});

const must = ({ machine }: Launch, args: readonly string[]): void => {
  const result = machine.docker.sync(args);
  if (result.status !== 0) {
    throw new BrowserFail(
      'docker',
      `docker ${String(args[0])} did not finish (exit ${result.status}): ` + tail(result.stderr, 2),
    );
  }
};

type Box = { readonly project: string; readonly name: string };

const named = ({ container, reason }: SealReason): string =>
  container ? `${container}: ${reason}` : reason;

const sealOrFail = (boxed: Boxed, { project, name }: Box, when: string): void => {
  const { machine, listed } = boxed;
  const seal = judgeNow(machine, project, doorSpec(listed));
  const mine = seal.raw.find((container) => at(container, 'Name') === `/${name}`);
  const mount = mine
    ? mountProblem(mine)
    : `the browser container ${name} is not among the containers of the project`;
  const why = [...seal.reasons.map(named), ...(mount ? [mount] : [])];
  if (!why.length) return;
  machine.docker.sync(['rm', '-f', '-v', name]);
  const lines = why.map((line) => `  ${line}`).join('\n');
  throw new BrowserFail('seal', `not sealed ${when} the browser:\n${lines}`);
};

const createArgs = (boxed: Boxed, { project, name }: Box): readonly string[] => {
  const { machine, env, image } = boxed;
  const tests = `type=bind,source=${join(machine.root, BROWSER_DIR)},target=/work/tests,readonly`;
  return [
    'create',
    '--name',
    name,
    '--label',
    `com.docker.compose.project=${project}`,
    '--network',
    sealedNetwork(project),
    '--init',
    '--shm-size',
    '512m',
    '--mount',
    tests,
    ...Object.entries(env).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
    image.id,
    'npx',
    'playwright',
    'test',
    '-c',
    '/work/tests/playwright.config.mjs',
  ];
};

const startSealed = async (boxed: Boxed, box: Box): Promise<Ran> => {
  const { machine, raw, seconds, refsIn } = boxed;
  const { docker, stopper } = machine;
  must(boxed, createArgs(boxed, box));
  sealOrFail(boxed, box, 'before starting');
  if (refsIn) {
    const separator = process.platform === 'win32' ? '\\' : '/';
    must(boxed, ['cp', `${refsIn}${separator}.`, `${box.name}:/out/refs`]);
  }
  // After a signal the main path stops here: the stopper removes the container by its label and
  // exits, and nothing is copied out or written.
  const result = await stopper.settle(
    docker.run(['start', '-a', box.name], { timeoutMs: seconds * 1000, maxBytes: MAX_LOG }),
  );
  if (result.cut) docker.sync(['kill', box.name]);
  sealOrFail(boxed, box, 'after');
  must(boxed, ['cp', `${box.name}:/out/.`, raw]);
  return ranOf(result);
};

export const inContainer = async (boxed: Boxed): Promise<Ran> => {
  const { machine, run } = boxed;
  const project = projectName(machine.root);
  const box = { project, name: `${project}-browser-${run}` };
  if (machine.root.includes(',')) {
    throw new BrowserFail(
      'path',
      'the project folder has a comma in its path, which a docker mount cannot hold. Move the ' +
        'project',
    );
  }
  try {
    return await startSealed(boxed, box);
  } finally {
    machine.docker.sync(['rm', '-f', '-v', box.name]);
  }
};

export const onHost = async (launch: Launch, command: BrowserSpec['command']): Promise<Ran> => {
  const { machine, raw, env, seconds } = launch;
  const [program, ...rest] = command ?? [];
  if (program === undefined) throw new TypeError('host mode has no command');
  const { stopper } = machine;
  const running = runProgram(program, rest, {
    cwd: join(machine.root, BROWSER_DIR),
    env: { ...process.env, ...env, PP_OUT: raw },
    timeoutMs: seconds * 1000,
    maxBytes: MAX_LOG,
    signal: stopper.signal(),
  });
  return ranOf(await stopper.settle(stopper.track(running)));
};
