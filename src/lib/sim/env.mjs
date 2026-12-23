import { existsSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { dockerSync, DockerError } from './docker.mjs';
import { MANIFEST, loadManifest } from './manifest.mjs';
import { composeArgs, PROBE_IMAGE } from './compose.mjs';

export const MIN_COMPOSE = [2, 18, 0];
const MIN_DISK = 5 * 1024 ** 3;
const ARCH = { x86_64: 'amd64', aarch64: 'arm64' };

const atLeast = (v, min) => {
  const got = v.split('.').map(Number);
  for (let i = 0; i < min.length; i++) if ((got[i] ?? 0) !== min[i]) return (got[i] ?? 0) > min[i];
  return true;
};

export function archIssues(root, images) {
  const info = dockerSync(root, ['info', '--format', '{{.Architecture}}']);
  const chip = ARCH[info.stdout.trim()] ?? info.stdout.trim();
  const out = [];
  for (const image of [...new Set(images)]) {
    const r = dockerSync(root, ['image', 'inspect', '--format', '{{.Architecture}}', image]);
    const built = r.stdout.trim();
    if (r.status === 0 && chip && built !== chip) out.push(`${image} is built for ${built}, this machine runs ${chip}: it runs under emulation or may crash-loop`);
  }
  return out;
}

export function dockerDiagnostics(root) {
  if (!existsSync(join(root, MANIFEST))) return [];
  const out = [];
  const warn = (text) => out.push({ level: 'warn', text });
  const ok = (text) => out.push({ level: 'ok', text });
  try {
    const server = dockerSync(root, ['version', '--format', '{{.Server.Version}}'], { timeout: 20000 });
    if (server.status !== 0) {
      warn('Docker is installed but the daemon is not answering, so sim up cannot run. Start Docker Desktop or the docker service');
      return out;
    }
    ok(`Docker daemon ${server.stdout.trim()}`);
    const compose = dockerSync(root, ['compose', 'version', '--short'], { timeout: 20000 });
    const version = compose.stdout.trim().replace(/^v/, '');
    if (compose.status !== 0) warn('the docker compose plugin was not found. Install Docker Compose v2');
    else if (!atLeast(version, MIN_COMPOSE)) warn(`docker compose ${version} is older than ${MIN_COMPOSE.join('.')}, the oldest phaseproof has been run against. Update Docker`);
    else ok(`docker compose ${version}`);
    const free = statfsSync(root);
    if (free.bavail * free.bsize < MIN_DISK) warn(`less than 5 GB of disk is free in ${root}; images and volumes need room`);
    let images = [PROBE_IMAGE];
    try {
      const listed = dockerSync(root, composeArgs(root, loadManifest(root), 'config', '--images'));
      if (listed.status === 0) images = [...images, ...listed.stdout.split('\n').map((s) => s.trim()).filter(Boolean)];
    } catch {
      warn(`${MANIFEST} has problems; sim up will say which`);
    }
    for (const text of archIssues(root, images)) warn(text);
  } catch (e) {
    if (!(e instanceof DockerError)) throw e;
    warn(e.message);
  }
  return out;
}
