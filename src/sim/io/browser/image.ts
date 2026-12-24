// The browser image: whether it is here, the pull the owner asks for, and the build on top of it.
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, statfsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readOrDefault } from '../../../kernel';
import { ppPath } from '../../../phase';
import { BROWSER_DIR, BrowserFail, imageRef, notHere, pinnedOf } from '../../browser/spec';
import { tail } from '../../environment/docker-client';
import type { Machine } from '../environment/machine';

const PULL_TIMEOUT_MS = 3_600_000;
const BUILD_TIMEOUT_MS = 1_200_000;
const GIGABYTE = 1024 ** 3;
const INSTALL =
  'RUN npm ci --ignore-scripts --no-audit --no-fund && mkdir -p /out/refs /out/shots && ' +
  'chmod -R 777 /out';

export type BuiltImage = { readonly ref: string; readonly name: string; readonly id: string };

export const imagePresent = ({ docker }: Machine, ref: string): boolean =>
  docker.sync(['image', 'inspect', '--format', '{{.Id}}', ref]).status === 0;

export const freeGigabytes = (path: string): number | null =>
  readOrDefault(() => {
    const stats = statfsSync(path);
    return Math.floor((stats.bavail * stats.bsize) / GIGABYTE);
  }, null);

export const pullBrowser = async (
  machine: Machine,
  version: string,
  out: (line: string) => void,
): Promise<void> => {
  const { root, docker, stopper } = machine;
  const ref = imageRef(version);
  if (imagePresent(machine, ref)) {
    out(`the browser image is already here: ${ref}`);
    return;
  }
  const free = freeGigabytes(root);
  const room = free === null ? '' : `, and ${free} GB are free here`;
  out(`pulling ${ref}: ${pinnedOf(version).size}${room}`);
  // Registered with the stopper like the probe's pull in simUp: Ctrl-C or a closed terminal
  // stops the docker group, and the process exits 130.
  const undo = stopper.on('abort', () => {});
  try {
    const pulled = await stopper.settle(docker.run(['pull', ref], { timeoutMs: PULL_TIMEOUT_MS }));
    if (pulled.status !== 0) {
      throw new BrowserFail('pull', `could not pull ${ref}: ${tail(pulled.stderr, 3)}`);
    }
  } finally {
    undo();
  }
  out(`pulled ${ref}`);
};

const makeContext = (root: string, base: string): string => {
  mkdirSync(ppPath(root, 'cache'), { recursive: true });
  const context = mkdtempSync(join(ppPath(root, 'cache'), 'browser-build-'));
  try {
    for (const file of ['package.json', 'package-lock.json']) {
      copyFileSync(join(root, BROWSER_DIR, file), join(context, file));
    }
    writeFileSync(
      join(context, 'Dockerfile'),
      `FROM ${base}\nWORKDIR /work\nCOPY package.json package-lock.json ./\n${INSTALL}\n`,
    );
  } catch (error) {
    removeContext(context);
    throw error;
  }
  return context;
};

const removeContext = (context: string): void =>
  rmSync(context, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

const buildIn = async ({ docker }: Machine, context: string, name: string): Promise<void> => {
  const built = await docker.run(['build', '--pull=false', '-t', name, context], {
    timeoutMs: BUILD_TIMEOUT_MS,
  });
  if (built.status !== 0) {
    const said = tail(`${built.stdout}\n${built.stderr}`, 12);
    throw new BrowserFail(
      'build',
      `the browser image could not be built from ${BROWSER_DIR}/package-lock.json:\n${said}`,
    );
  }
};

// Built with the network on, before anything is sealed, like every image of the simulation: the
// base image plus the packages the lockfile names.
export const buildImage = async (
  machine: Machine,
  version: string,
  project: string,
): Promise<BuiltImage> => {
  const base = imageRef(version);
  if (!imagePresent(machine, base)) throw new BrowserFail('image', notHere(version));
  const context = makeContext(machine.root, base);
  const name = `${project}-browser:${version}`;
  try {
    await buildIn(machine, context, name);
  } finally {
    removeContext(context);
  }
  const shown = machine.docker.sync(['image', 'inspect', '--format', '{{.Id}}', name]);
  if (shown.status !== 0 || !shown.stdout.trim()) {
    throw new BrowserFail('build', 'the browser image was built but docker cannot show its id');
  }
  return { ref: base, name, id: shown.stdout.trim() };
};
