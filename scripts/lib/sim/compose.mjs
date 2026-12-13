import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { sha256 } from '../project.mjs';
import { DOOR, OVERLAY } from './manifest.mjs';

export const DOOR_IMAGE = 'nginx:1.30.9-alpine3.24-slim';
export const PROBE_IMAGE = 'curlimages/curl:8.24.0';
export const MOCK_IMAGE = 'wiremock/wiremock:3.13.2';

export const projectName = (root) => `pp-sim-${sha256(realpathSync(root)).slice(0, 8)}`;
export const sealedNetwork = (project) => `${project}_sealed`;
export const probeName = (project) => `${project}-probe`;
export const projectFilter = (project) => `label=com.docker.compose.project=${project}`;

export function composeArgs(root, manifest, ...rest) {
  const files = [...(manifest.compose ?? []), manifest.overlay ?? OVERLAY].map((f) => join(root, f));
  return ['compose', '-p', projectName(root), '--project-directory', root, ...files.flatMap((f) => ['-f', f]), ...rest];
}

export const renderedArgs = (root, file, ...rest) => ['compose', '-p', projectName(root), '--project-directory', root, '-f', file, ...rest];

export const doorHealth = (port) => ({ test: ['CMD', 'nc', '-z', '127.0.0.1', String(port)], interval: '3s', timeout: '3s', retries: 20 });

export function doorSpec(door) {
  const servers = Object.entries(door).map(([service, port]) => `server { listen ${port}; set $up ${service}:${port}; proxy_pass $up; }`);
  return {
    image: DOOR_IMAGE,
    conf: `events {} stream { resolver 127.0.0.11 valid=5s; ${servers.join(' ')} }`,
    entrypoint: ['/bin/sh', '-c', `printf '%s\\n' "$DOOR_CONF" > /tmp/door.conf && exec nginx -c /tmp/door.conf -g 'daemon off;'`],
    ports: Object.values(door),
    health: doorHealth(Object.values(door)[0] ?? 80),
    service: DOOR,
  };
}
