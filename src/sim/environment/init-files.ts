// Puts sim.json and the overlay together from what was drafted.
import { propertyOf } from '../scenarios/property';
import { doorSpec } from './compose';
import type { MockArg } from './init-args';
import { mockEntry } from './init-mocks';
import { prettyManifest, yamlOf } from './init-text';
import { OVERLAY } from './manifest-types';

const HEAD =
  '# Written by phaseproof sim init. Every service sits on the sealed (internal) network; the ' +
  'door is the one way in.\n# phaseproof removes the published ports of every other service ' +
  'when it reads this file together with the compose file of the project.\n';

export type Parts = {
  // The base name of the project folder.
  readonly folder: string;
  readonly file: string | undefined;
  readonly services: Readonly<Record<string, unknown>>;
  readonly overlay: Readonly<Record<string, unknown>>;
  readonly door: Readonly<Record<string, number>>;
  readonly mocks: readonly MockArg[];
};

const nameOf = (folder: string): string =>
  folder
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'sim';

const doorService = (door: Parts['door']): object => {
  const spec = doorSpec(door);
  return {
    image: spec.image,
    entrypoint: spec.entrypoint,
    environment: { DOOR_CONF: spec.conf },
    ports: spec.ports.map((port) => `127.0.0.1::${port}`),
    healthcheck: spec.health,
    networks: ['sealed', 'front'],
  };
};

export const manifestOf = ({ folder, file, services, door, mocks }: Parts): object => {
  const entries = Object.fromEntries(mocks.map((mock) => [mock.api, mockEntry(mock)]));
  return {
    version: 1,
    name: nameOf(folder),
    ...(file ? { compose: [file] } : {}),
    overlay: OVERLAY,
    services,
    door,
    ...(mocks.length ? { mocks: entries } : {}),
  };
};

export const overlayText = ({ overlay, door }: Parts): string => {
  const services = { ...overlay, door: doorService(door) };
  const networks = { sealed: { internal: true }, front: {} };
  return `${HEAD}${yamlOf({ services, networks })}`;
};

export const manifestText = prettyManifest;

export const unmockedNotes = (
  entries: readonly unknown[],
  mocks: readonly MockArg[],
): readonly string[] =>
  entries
    .filter((entry) => propertyOf(entry, 'kind') === 'outside API')
    .map((entry) => propertyOf(entry, 'name'))
    .filter((name) => !mocks.some((mock) => mock.api === name))
    .map(
      (name) =>
        `${name} is an outside API with no mock yet: phaseproof sim init --mock ` +
        `${name}=<openapi file>@<service>.<ENV_KEY> on a fresh sim/, or add a stub folder by hand`,
    );
