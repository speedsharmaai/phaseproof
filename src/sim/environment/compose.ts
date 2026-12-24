// What phaseproof asks docker compose for, and the door it adds to a simulation.
import { join } from 'node:path';
import { DOOR, OVERLAY, type Manifest } from './manifest-types';

// Pinned by the digest of the multi-arch index, so a tag moved or an image built under the same
// name is not the door.
export const DOOR_DIGEST =
  'sha256:2192246648c6f5e77d39051cc572201eca0eb006a4bad0347eeab4768415b682';
export const DOOR_IMAGE = `nginx:1.30.9-alpine3.24-slim@${DOOR_DIGEST}`;
export const PROBE_IMAGE =
  'curlimages/curl:8.24.0@sha256:7e4453d5b75226300a567e6b7b865d8c0da503d1550bbf5cd57849d69c8d9d4c';
export const MOCK_IMAGE = 'wiremock/wiremock:3.13.2';

export const sealedNetwork = (project: string): string => `${project}_sealed`;
export const probeName = (project: string): string => `${project}-probe`;
export const projectFilter = (project: string): string =>
  `label=com.docker.compose.project=${project}`;

export type Compose = { readonly root: string; readonly project: string };

const base = ({ root, project }: Compose): readonly string[] => [
  'compose',
  '-p',
  project,
  '--project-directory',
  root,
];

// The project's own compose files and the simulation's overlay.
export const composeArgs = (
  compose: Compose,
  manifest: Pick<Manifest, 'compose' | 'overlay'>,
  rest: readonly string[],
): readonly string[] => {
  const files = [...(manifest.compose ?? []), manifest.overlay ?? OVERLAY].map((file) =>
    join(compose.root, file),
  );
  return [...base(compose), ...files.flatMap((file) => ['-f', file]), ...rest];
};

// One compose file phaseproof wrote itself, from the model docker rendered.
export const renderedArgs = (
  compose: Compose,
  file: string,
  rest: readonly string[],
): readonly string[] => [...base(compose), '-f', file, ...rest];

export type Healthcheck = {
  readonly test: readonly string[];
  readonly interval: string;
  readonly timeout: string;
  readonly retries: number;
};

export const doorHealth = (port: unknown): Healthcheck => ({
  test: ['CMD', 'nc', '-z', '127.0.0.1', String(port)],
  interval: '3s',
  timeout: '3s',
  retries: 20,
});

export type Door = {
  readonly image: string;
  readonly conf: string;
  readonly entrypoint: readonly string[];
  readonly ports: readonly number[];
  readonly health: Healthcheck;
  readonly service: string;
};

export const doorSpec = (door: Readonly<Record<string, number>>): Door => {
  const servers = Object.entries(door).map(
    ([service, port]) => `server { listen ${port}; set $up ${service}:${port}; proxy_pass $up; }`,
  );
  const start =
    `printf '%s\\n' "$DOOR_CONF" > /tmp/door.conf && ` +
    `exec nginx -c /tmp/door.conf -g 'daemon off;'`;
  return {
    image: DOOR_IMAGE,
    conf: `events {} stream { resolver 127.0.0.11 valid=5s; ${servers.join(' ')} }`,
    entrypoint: ['/bin/sh', '-c', start],
    ports: Object.values(door),
    health: doorHealth(Object.values(door)[0] ?? 80),
    service: DOOR,
  };
};
