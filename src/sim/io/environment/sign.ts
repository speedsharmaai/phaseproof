// Everything approve checks and records for **Proof:** required.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { SIM_DIR } from '../../../phase';
import { simDigests } from '../../../phase/io';
import { ManifestError, type Manifest } from '../../environment/manifest-types';
import {
  overlayFile,
  overlayProblems,
  overlaySummary,
  type Services,
} from '../../environment/overlay-rules';
import { ProofRefusal } from '../../environment/refusal';
import { checkNoiseAgainst } from '../../scenarios/noise';
import { ScenarioError } from '../../scenarios/scenario';
import { loadScenarios } from '../scenarios/load';
import { dockerIdentity, type DockerIdentity } from './identity';
import type { Machine } from './machine';
import { loadManifest } from './manifest';
import { mergedModel } from './overlay';

const PLAIN = /^(?:hardlink:)?[0-9a-f]{64}$/;

export type Signature = {
  readonly files: Readonly<Record<string, string>>;
  readonly docker: DockerIdentity | null;
  readonly lines: readonly string[];
};

const refuse = (message: string): never => {
  throw new ProofRefusal(message);
};

const readySimulation = (root: string) => {
  try {
    const manifest = loadManifest(root);
    const scenarios = loadScenarios(root, manifest);
    const noise = checkNoiseAgainst(manifest, scenarios);
    if (noise.length) throw new ScenarioError(noise.join('\n'));
    return { manifest, scenarios };
  } catch (error) {
    if (!(error instanceof ManifestError) && !(error instanceof ScenarioError)) throw error;
    return refuse(`proof is required, but the simulation is not ready to sign:\n${error.message}`);
  }
};

const plainFiles = (root: string): Readonly<Record<string, string>> => {
  const files = simDigests(root);
  const odd = Object.entries(files).find(
    ([, digest]) => !PLAIN.test(digest) || digest.startsWith('hardlink:'),
  );
  if (odd) {
    refuse(
      `proof is required, and sim/ may hold plain files only. ${odd[0]} is a link, a hard ` +
        'link, too large or unreadable',
    );
  }
  return files;
};

const signedPlaces = (manifest: Manifest): string => {
  const overlay = overlayFile(manifest);
  if (!overlay.startsWith(`${SIM_DIR}/`)) {
    refuse(
      `proof is required, but the overlay ${overlay} is outside sim/, so it would not be ` +
        'signed. Move it into sim/',
    );
  }
  const inside = (manifest.compose ?? []).find((file) => file.startsWith(`${SIM_DIR}/`));
  if (inside) {
    refuse(
      `proof is required, but ${inside} is listed as one of the project's own compose files ` +
        "and sits under sim/. The project's services belong outside sim/",
    );
  }
  return overlay;
};

type Models = { readonly base: Services; readonly merged: Services };

const modelsOf = (machine: Machine, manifest: Manifest, overlay: string): Models => {
  const files = manifest.compose ?? [];
  try {
    return {
      base: mergedModel(machine, files),
      merged: mergedModel(machine, [...files, overlay]),
    };
  } catch (error) {
    const why = error instanceof Error ? error.message : undefined;
    return refuse(`proof is required, but ${String(why)}`);
  }
};

const summaryOf = (machine: Machine, manifest: Manifest, overlay: string): readonly string[] => {
  const { base, merged } = modelsOf(machine, manifest, overlay);
  const problems = overlayProblems(base, merged);
  const [first] = problems;
  if (first) {
    const more = problems.length > 1 ? ` (and ${problems.length - 1} more)` : '';
    refuse(
      `the overlay is refused: service ${first.service}, key ${first.key}: ` +
        `${first.message}${more}`,
    );
  }
  return overlaySummary(base, merged);
};

export const signProof = (machine: Machine): Signature => {
  const { root } = machine;
  const { manifest, scenarios } = readySimulation(root);
  if (!scenarios.length) {
    refuse('proof is required, but sim/scenarios/ has no scenario to sign');
  }
  const files = plainFiles(root);
  const overlay = signedPlaces(manifest);
  const docker = dockerIdentity(machine.docker);
  const isThere = existsSync(join(root, overlay));
  if (isThere && !docker.daemonId) {
    refuse(
      'proof is required: approve reads the merged compose configuration to check the ' +
        'overlay, and Docker is not answering. Start Docker, then approve again',
    );
  }
  const lines = isThere ? summaryOf(machine, manifest, overlay) : [];
  return { files, docker: docker.daemonId ? docker : null, lines };
};
