// `sim pull-browser`, and what doctor says about the browser step.
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, readOrDefault } from '../../../kernel';
import {
  BrowserFail,
  browserSpec,
  imageRef,
  isPinned,
  pinnedOf,
  unknownVersion,
  type BrowserSpec,
} from '../../browser/spec';
import type { Diagnostic } from '../../environment/diagnostics';
import { DockerError } from '../../environment/docker-client';
import { ManifestError } from '../../environment/manifest-types';
import { SimRefusal } from '../../environment/refusal';
import type { Machine } from '../environment/machine';
import { loadManifest } from '../environment/manifest';
import { freeGigabytes, imagePresent, pullBrowser } from './image';

const REALTIME = /"kind"\s*:\s*"realtime"/;
const MIN_FREE_GB = 8;
const MAX_SCENARIOS = 50;
const MAX_SCENARIO_BYTES = 128 * 1024;

const declared = (root: string): BrowserSpec | null => {
  try {
    return browserSpec(loadManifest(root));
  } catch (error) {
    if (error instanceof ManifestError) throw new SimRefusal(error.message);
    throw error;
  }
};

const specToPull = (root: string): BrowserSpec => {
  const spec = declared(root);
  if (!spec || spec.mode !== 'container') {
    throw new SimRefusal(
      'sim/sim.json has no "browser" section in container mode, so there is no browser image ' +
        'to pull',
    );
  }
  if (!isPinned(spec.version)) throw new SimRefusal(unknownVersion(spec.version));
  return spec;
};

const pull = async (
  machine: Machine,
  version: string,
  out: (line: string) => void,
): Promise<void> => {
  try {
    await pullBrowser(machine, version, out);
  } catch (error) {
    if (error instanceof BrowserFail) throw new SimRefusal(error.message);
    throw error;
  }
};

// Says what the image is and how big, and downloads it only without --check. The skill asks the
// owner first.
export const simPullBrowser = async (
  machine: Machine,
  args: readonly string[],
  out: (line: string) => void,
): Promise<void> => {
  if (args.length > 1 || (args[0] !== undefined && args[0] !== '--check')) {
    throw new SimRefusal('usage: phaseproof sim pull-browser [--check]');
  }
  const { version } = specToPull(machine.root);
  const ref = imageRef(version);
  const here = imagePresent(machine, ref);
  const state = here ? 'present on this machine' : 'not present on this machine';
  out(`browser image: ${ref}\nsize: ${pinnedOf(version).size}\nstate: ${state}`);
  if (args[0] === '--check' || here) return;
  await pull(machine, version, out);
};

const usesRealtime = (path: string): boolean =>
  readOrDefault(
    () => lstatSync(path).size <= MAX_SCENARIO_BYTES && REALTIME.test(readFileSync(path, 'utf8')),
    false,
  );

const nodeWarning = (names: readonly string[], node: string): readonly Diagnostic[] => {
  const [first] = names;
  if (first === undefined || Number(node.split('.')[0]) >= 22) return [];
  const users = names.length > 1 ? ` and ${names.length - 1} more use` : ' uses';
  return [
    {
      level: 'warn',
      text:
        `${first}${users} the realtime step, and this step needs Node 22 (this is Node ${node}), ` +
        'because Node 20 has no built-in WebSocket. phaseproof can still check the scenario ' +
        'files on Node 20',
    },
  ];
};

const missingImage = (machine: Machine, version: string): Diagnostic => {
  const free = freeGigabytes(machine.root);
  const isShort = free !== null && free < MIN_FREE_GB;
  const short = isShort
    ? `: less than ${MIN_FREE_GB} GB, so make room before phaseproof sim pull-browser`
    : '';
  const room = free === null ? '' : `, and ${free} GB are free here${short}`;
  return {
    level: isShort ? 'warn' : 'ok',
    text:
      `browser image ${imageRef(version)} is not on this machine: ` +
      `${pinnedOf(version).size}${room}`,
  };
};

const imageState = (machine: Machine): readonly Diagnostic[] => {
  const loaded = attempt(() => browserSpec(loadManifest(machine.root)));
  const spec = loaded.ok ? loaded.value : null;
  if (!spec || spec.mode !== 'container' || !isPinned(spec.version)) return [];
  try {
    if (!imagePresent(machine, imageRef(spec.version))) {
      return [missingImage(machine, spec.version)];
    }
    const text = `browser image ${pinnedOf(spec.version).tag} is on this machine`;
    return [{ level: 'ok', text }];
  } catch (error) {
    if (!(error instanceof DockerError)) throw error;
    return [];
  }
};

// For doctor: the realtime step needs Node 22, and the browser image is a large download.
export const browserDiagnostics = (
  machine: Machine,
  { node }: { readonly node: string },
): readonly Diagnostic[] => {
  const folder = join(machine.root, 'sim', 'scenarios');
  const listed = attempt(() => readdirSync(folder));
  if (!listed.ok) return [];
  const using = listed.value
    .filter((name) => name.endsWith('.json'))
    .slice(0, MAX_SCENARIOS)
    .filter((name) => usesRealtime(join(folder, name)));
  return [...nodeWarning(using, node), ...imageState(machine)];
};
