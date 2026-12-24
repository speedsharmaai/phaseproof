// One browser step: run the test file, then copy out what it left, hash it, and say what it showed.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { BROWSER_DIR, BrowserFail, lastChars, type BrowserSpec } from '../../browser/spec';
import { EvidenceError } from '../../browser/evidence';
import { DockerError, tail } from '../../environment/docker-client';
import type { Manifest } from '../../environment/manifest-types';
import { propertyOf } from '../../scenarios/property';
import type { Machine } from '../environment/machine';
import { collect, type Entry } from './collect';
import { inContainer, MAX_LOG, onHost, type Launch, type Ran } from './container';
import type { BuiltImage } from './image';
import { referencesFor, type References } from './references';

export type BrowserContext = {
  readonly machine: Machine;
  readonly listed: Manifest['door'];
  // The host port of each service the door fronts.
  readonly door: Readonly<Record<string, number | string>>;
  // The folder of this run, under the cache.
  readonly dir: string;
  readonly spec: BrowserSpec;
  // Built for container mode only.
  readonly image: BuiltImage | null;
  readonly references?: References | null | undefined;
  readonly hide?: ((text: string) => string) | undefined;
  readonly at: { readonly scenario: string; readonly label: string };
  readonly nextRun: () => number;
  // Takes what the run left, whether the step then passes or fails.
  readonly keep: (entries: readonly Entry[]) => void;
};

export type BrowserStep = {
  readonly test: string;
  readonly viewport?: string | undefined;
  readonly timeout?: number | undefined;
};

export type Shown = {
  readonly screenshots: readonly { readonly name: unknown; readonly verdict: unknown }[];
  readonly videos: number;
};

type Folders = { readonly raw: string; readonly refsIn: string; readonly copied: number };

const remove = (folder: string): void =>
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

const prepare = (context: BrowserContext): Folders => {
  const { dir, spec, references } = context;
  const { scenario, label } = context.at;
  const raw = join(dir, 'browser-raw', `${scenario}.${label}`);
  const refsIn = join(dir, 'browser-refs', `${scenario}.${label}`);
  rmSync(raw, { recursive: true, force: true });
  mkdirSync(raw, { recursive: true });
  const wanted = { mode: spec.mode, scenario, step: label };
  const copied = referencesFor(references, wanted, refsIn);
  if (spec.mode === 'host' && copied) {
    mkdirSync(join(raw, 'refs'), { recursive: true });
    for (const file of readdirSync(refsIn)) {
      copyFileSync(join(refsIn, file), join(raw, 'refs', file));
    }
  }
  return { raw, refsIn, copied };
};

const appAddress = ({ door, spec }: BrowserContext): string => {
  if (spec.mode !== 'host') return `http://${spec.app.service}:${spec.app.port}`;
  const port = door[spec.app.service];
  if (!port) {
    throw new BrowserFail(
      'door',
      `host mode opens the app through the door, and ${spec.app.service} is not listed under ` +
        'door in sim.json',
    );
  }
  return `http://127.0.0.1:${port}`;
};

const envOf = (context: BrowserContext, step: BrowserStep): Launch['env'] => {
  const { spec, references } = context;
  return {
    PP_APP_URL: appAddress(context),
    PP_TEST: step.test,
    PP_OUT: '/out',
    PP_MODE: references ? 'compare' : 'write',
    PP_VIEWPORT: JSON.stringify(spec.viewports[step.viewport ?? spec.first]),
  };
};

const start = async (
  context: BrowserContext,
  launch: Launch,
  refsIn: string | null,
): Promise<Ran> => {
  const { spec, image, nextRun } = context;
  try {
    if (spec.mode === 'host') return await onHost(launch, spec.command);
    if (!image) throw new TypeError('container mode has no image');
    return await inContainer({ ...launch, image, refsIn, run: nextRun() });
  } catch (error) {
    if (error instanceof DockerError) throw new BrowserFail('docker', error.message);
    throw error;
  }
};

const gather = (context: BrowserContext, { raw, refsIn }: Folders): readonly Entry[] => {
  const { scenario, label } = context.at;
  try {
    return collect(raw, join(context.dir, 'evidence'), { scenario, step: label });
  } catch (error) {
    if (error instanceof EvidenceError) throw new BrowserFail('evidence', error.message);
    throw error;
  } finally {
    remove(raw);
    remove(refsIn);
  }
};

const failIfBroken = (context: BrowserContext, ran: Ran, seconds: number): void => {
  if (ran.cut === 'too-large') {
    throw new BrowserFail(
      'too-large',
      `the browser printed more than ${MAX_LOG / 1024 / 1024} MB of output and was stopped`,
    );
  }
  if (ran.cut) {
    throw new BrowserFail(
      'timeout',
      `the browser did not finish within ${seconds} seconds and was stopped`,
    );
  }
  if (ran.status !== 0) {
    const said = lastChars(context.hide, tail(ran.log, 15), 1500);
    throw new BrowserFail('test', `the browser test failed (exit ${ran.status}):\n${said}`);
  }
};

const shownBy = (found: readonly Entry[]): Shown => ({
  screenshots: found
    .filter((entry) => entry.kind === 'screenshot')
    .map((entry) => ({ name: propertyOf(entry, 'name'), verdict: propertyOf(entry, 'verdict') })),
  videos: found.filter((entry) => entry.kind === 'video').length,
});

export const runBrowser = async (context: BrowserContext, step: BrowserStep): Promise<Shown> => {
  const { machine, spec, listed, keep } = context;
  if (!existsSync(join(machine.root, BROWSER_DIR, step.test))) {
    throw new BrowserFail('test', `${BROWSER_DIR}/${step.test} was not found`);
  }
  const seconds = step.timeout ?? spec.seconds;
  const folders = prepare(context);
  const env = envOf(context, step);
  const launch = { machine, listed, raw: folders.raw, env, seconds };
  const ran = await start(context, launch, folders.copied ? folders.refsIn : null);
  const found = gather(context, folders);
  keep(found);
  failIfBroken(context, ran, seconds);
  return shownBy(found);
};
