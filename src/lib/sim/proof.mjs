import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DockerError, dockerProgram, dockerSync } from './docker.mjs';
import { ManifestError, loadManifest } from './manifest.mjs';
import { ScenarioError, checkNoiseAgainst, loadScenarios } from './scenario.mjs';
import { mergedModel, overlayFile, overlayProblems, overlaySummary } from './overlay-rules.mjs';
import { SIM_DIR, simDigests } from '../project.mjs';

export class ProofRefusal extends Error {}
const refuse = (m) => {
  throw new ProofRefusal(m);
};

// The docker program, the endpoint it resolves to and the daemon's own id. An agent that replaces the program or the daemon is not caught.
export function dockerIdentity(root) {
  let path = null;
  try {
    path = dockerProgram(root);
  } catch (e) {
    if (!(e instanceof DockerError)) throw e;
  }
  const ask = (args) => {
    try {
      const r = dockerSync(root, args, { timeout: 20000 });
      return r.status === 0 ? r.stdout.trim() || null : null;
    } catch {
      return null;
    }
  };
  if (!path) return { path: null, endpoint: null, daemonId: null };
  return { path, endpoint: process.env.DOCKER_HOST || ask(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']), daemonId: ask(['info', '--format', '{{.ID}}']) };
}

const PLAIN = /^(?:hardlink:)?[0-9a-f]{64}$/;

// Everything approve checks and records for **Proof:** required. Returns {files, docker, lines}.
export function signProof(root) {
  let manifest;
  let scenarios;
  try {
    manifest = loadManifest(root);
    scenarios = loadScenarios(root, manifest);
    const noise = checkNoiseAgainst(manifest, scenarios);
    if (noise.length) throw new ScenarioError(noise.join('\n'));
  } catch (e) {
    if (!(e instanceof ManifestError) && !(e instanceof ScenarioError)) throw e;
    refuse(`proof is required, but the simulation is not ready to sign:\n${e.message}`);
  }
  if (!scenarios.length) refuse('proof is required, but sim/scenarios/ has no scenario to sign');
  const files = simDigests(root);
  const odd = Object.entries(files).filter(([, v]) => !PLAIN.test(v) || v.startsWith('hardlink:'));
  if (odd.length) refuse(`proof is required, and sim/ may hold plain files only. ${odd[0][0]} is a link, a hard link, too large or unreadable`);
  const overlay = overlayFile(manifest);
  if (!overlay.startsWith(`${SIM_DIR}/`)) refuse(`proof is required, but the overlay ${overlay} is outside sim/, so it would not be signed. Move it into sim/`);
  const outside = (manifest.compose ?? []).find((f) => f.startsWith(`${SIM_DIR}/`));
  if (outside) refuse(`proof is required, but ${outside} is listed as one of the project's own compose files and sits under sim/. The project's services belong outside sim/`);
  const docker = dockerIdentity(root);
  const lines = [];
  if (existsSync(join(root, overlay))) {
    if (!docker.daemonId) refuse('proof is required: approve reads the merged compose configuration to check the overlay, and Docker is not answering. Start Docker, then approve again');
    let base;
    let merged;
    try {
      base = mergedModel(root, manifest.compose ?? []);
      merged = mergedModel(root, [...(manifest.compose ?? []), overlay]);
    } catch (e) {
      refuse(`proof is required, but ${e.message}`);
    }
    const problems = overlayProblems(base, merged);
    if (problems.length) refuse(`the overlay is refused: service ${problems[0].service}, key ${problems[0].key}: ${problems[0].message}${problems.length > 1 ? ` (and ${problems.length - 1} more)` : ''}`);
    lines.push(...overlaySummary(base, merged));
  }
  return { files, docker: docker.daemonId ? docker : null, lines };
}
