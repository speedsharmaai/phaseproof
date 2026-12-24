import { existsSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { attempt } from '../../../kernel';
import { composeArgs, PROBE_IMAGE } from '../../environment/compose';
import {
  chipName,
  composeDiagnostic,
  ok,
  warn,
  type Diagnostic,
} from '../../environment/diagnostics';
import { DockerError } from '../../environment/docker-client';
import { MANIFEST } from '../../environment/manifest-types';
import type { Docker } from './docker';
import { loadManifest } from './manifest';
import { projectName } from './project';

const MIN_DISK = 5 * 1024 ** 3;
const ASK_TIMEOUT_MS = 20_000;

export const archIssues = (docker: Docker, images: readonly string[]): readonly string[] => {
  const info = docker.sync(['info', '--format', '{{.Architecture}}']);
  const chip = chipName(info.stdout.trim());
  return [...new Set(images)].flatMap((image) => {
    const result = docker.sync(['image', 'inspect', '--format', '{{.Architecture}}', image]);
    const built = result.stdout.trim();
    if (result.status !== 0 || !chip || built === chip) return [];
    return [
      `${image} is built for ${built}, this machine runs ${chip}: it runs under emulation or ` +
        'may crash-loop',
    ];
  });
};

type Looking = { readonly root: string; readonly docker: Docker };

const composeVersion = (docker: Docker): Diagnostic => {
  const result = docker.sync(['compose', 'version', '--short'], ASK_TIMEOUT_MS);
  return composeDiagnostic(result.status === 0, result.stdout.trim().replace(/^v/, ''));
};

const diskDiagnostics = (root: string): readonly Diagnostic[] => {
  const free = statfsSync(root);
  if (free.bavail * free.bsize >= MIN_DISK) return [];
  return [warn(`less than 5 GB of disk is free in ${root}; images and volumes need room`)];
};

// The images of the simulation, the probe's first. A manifest with problems leaves only that one.
type Images = { readonly problems: readonly Diagnostic[]; readonly images: readonly string[] };

const simImages = ({ root, docker }: Looking): Images => {
  const listed = attempt(() => {
    const compose = { root, project: projectName(root) };
    return docker.sync(composeArgs(compose, loadManifest(root), ['config', '--images']));
  });
  if (!listed.ok) {
    const problem = warn(`${MANIFEST} has problems; sim up will say which`);
    return { problems: [problem], images: [PROBE_IMAGE] };
  }
  if (listed.value.status !== 0) return { problems: [], images: [PROBE_IMAGE] };
  const images = listed.value.stdout.split('\n').map((line) => line.trim());
  return { problems: [], images: [PROBE_IMAGE, ...images.filter(Boolean)] };
};

const look = (looking: Looking, found: Diagnostic[]): void => {
  const { root, docker } = looking;
  const server = docker.sync(['version', '--format', '{{.Server.Version}}'], ASK_TIMEOUT_MS);
  if (server.status !== 0) {
    found.push(
      warn(
        'Docker is installed but the daemon is not answering, so sim up cannot run. Start ' +
          'Docker Desktop or the docker service',
      ),
    );
    return;
  }
  found.push(ok(`Docker daemon ${server.stdout.trim()}`));
  found.push(composeVersion(docker));
  found.push(...diskDiagnostics(root));
  const { problems, images } = simImages(looking);
  found.push(...problems);
  found.push(...archIssues(docker, images).map(warn));
};

export const dockerDiagnostics = (looking: Looking): readonly Diagnostic[] => {
  if (!existsSync(join(looking.root, MANIFEST))) return [];
  const found: Diagnostic[] = [];
  try {
    look(looking, found);
  } catch (error) {
    if (!(error instanceof DockerError)) throw error;
    found.push(warn(error.message));
  }
  return found;
};
