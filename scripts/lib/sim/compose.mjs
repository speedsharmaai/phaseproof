import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { sha256 } from '../project.mjs';
import { DOOR, OVERLAY } from './manifest.mjs';

// Pinned by the digest of the multi-arch index, so a tag moved or an image built under the same name is not the door.
export const DOOR_DIGEST = 'sha256:2192246648c6f5e77d39051cc572201eca0eb006a4bad0347eeab4768415b682';
export const DOOR_IMAGE = `nginx:1.30.9-alpine3.24-slim@${DOOR_DIGEST}`;
export const PROBE_IMAGE = 'curlimages/curl:8.24.0@sha256:7e4453d5b75226300a567e6b7b865d8c0da503d1550bbf5cd57849d69c8d9d4c';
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
