// The manifest and the scenarios a run plays.
import { ManifestError, type Manifest } from '../../environment/manifest-types';
import { refuse } from '../../environment/refusal';
import { checkNoiseAgainst, type Loaded } from '../../scenarios/noise';
import { ScenarioError } from '../../scenarios/scenario';
import { loadManifest } from '../environment/manifest';
import { loadScenarios } from './load';
import type { Scenario } from './play';

// A scenario as it was checked on loading.
export type Ready = Loaded & { readonly scenario: Loaded['scenario'] & Scenario };

export type ToRun = { readonly manifest: Manifest; readonly scenarios: readonly Ready[] };

const isReady = (found: Loaded): found is Ready => Array.isArray(found.scenario['steps']);

const ready = (found: Loaded): Ready => {
  if (!isReady(found)) throw new TypeError(`${found.file} lists no steps`);
  return found;
};

const everything = (root: string) => {
  try {
    const manifest = loadManifest(root);
    const scenarios = loadScenarios(root, manifest);
    const noise = checkNoiseAgainst(manifest, scenarios);
    if (noise.length) throw new ScenarioError(noise.join('\n'));
    return { manifest, scenarios };
  } catch (error) {
    if (!(error instanceof ManifestError) && !(error instanceof ScenarioError)) throw error;
    return refuse(error.message);
  }
};

export const loadRun = (root: string, names: readonly string[] = []): ToRun => {
  const { manifest, scenarios } = everything(root);
  if (!scenarios.length) {
    refuse(
      'sim/scenarios/ has no scenario. Write one, or copy a template from templates/scenarios/',
    );
  }
  const unknown = names.filter((name) => !scenarios.some((found) => found.name === name));
  if (unknown.length) {
    refuse(
      `no such scenario in sim/scenarios/: ${unknown.slice(0, 3).join(', ')}. Scenarios: ` +
        scenarios.map(({ name }) => name).join(', '),
    );
  }
  const chosen = names.length ? scenarios.filter(({ name }) => names.includes(name)) : scenarios;
  return { manifest, scenarios: chosen.map(ready) };
};
