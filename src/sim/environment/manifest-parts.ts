// The top of sim.json, its services, its door and its mocks.
import { isAbsolute } from 'node:path';
import { isRecord } from '../../kernel';
import { DOOR, NAME, isPort, isWholeFrom, problem, type Problem } from './manifest-types';

const HEALTH: readonly unknown[] = ['healthcheck', 'exit0'];
const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

type Entries = Readonly<Record<string, unknown>>;

const isPath = (value: unknown): boolean =>
  typeof value === 'string' &&
  value !== '' &&
  !isAbsolute(value) &&
  !/^[A-Za-z]:/.test(value) &&
  !value.split(/[\\/]/).includes('..');

const unless = (isFine: boolean, key: string, message: string): readonly Problem[] =>
  isFine ? [] : [problem(key, message)];

export const headProblems = (manifest: Entries): readonly Problem[] => {
  const { version, name, compose, overlay, timeoutSeconds } = manifest;
  const paths = 'must be a list of paths inside the project';
  return [
    ...unless(version === 1, 'version', 'must be 1'),
    ...unless(
      typeof name === 'string' && NAME.test(name),
      'name',
      'must be a short name made of letters, digits, "-" and "_"',
    ),
    ...unless(
      compose === undefined || (Array.isArray(compose) && compose.every(isPath)),
      'compose',
      paths,
    ),
    ...unless(
      overlay === undefined || isPath(overlay),
      'overlay',
      'must be a path inside the project',
    ),
    ...unless(
      timeoutSeconds === undefined || isWholeFrom(timeoutSeconds, 1, 1800),
      'timeoutSeconds',
      'must be a whole number of seconds from 1 to 1800',
    ),
  ];
};

const serviceProblems = (name: string, service: unknown): readonly Problem[] => {
  const at = `services.${name}`;
  if (name === DOOR) {
    return [problem(at, `"${DOOR}" is the proxy phaseproof adds; do not list it`)];
  }
  if (!NAME.test(name)) return [problem(at, 'is not a valid service name')];
  if (!isRecord(service) || service['health'] === undefined) {
    const message =
      `service "${name}" has no health check: set it to "healthcheck" (its compose definition ` +
      'has one) or "exit0" (a job that runs once and finishes)';
    return [problem(`${at}.health`, message)];
  }
  if (HEALTH.includes(service['health'])) return [];
  const message =
    `service "${name}" has health "${service['health']}", which is not known: use ` +
    '"healthcheck" or "exit0"';
  return [problem(`${at}.health`, message)];
};

export const servicesProblems = (listed: unknown): readonly Problem[] => {
  const services = isRecord(listed) ? listed : {};
  const isEmpty = !isRecord(listed) || Object.keys(services).length === 0;
  const message = 'list every service of the simulation, each with how to tell it is healthy';
  return [
    ...unless(!isEmpty, 'services', message),
    ...Object.entries(services).flatMap(([name, service]) => serviceProblems(name, service)),
  ];
};

export const doorProblems = (door: unknown, services: Entries): readonly Problem[] => {
  if (!isRecord(door) || Object.keys(door).length === 0) {
    const message = 'name at least one service and its port, so the host has a way in';
    return [problem('door', message)];
  }
  const entries = Object.entries(door);
  return entries.flatMap(([name, port], index) => {
    const at = `door.${name}`;
    const unknown = unless(name in services, at, `service "${name}" is not in services`);
    if (!isPort(port)) return [...unknown, problem(at, 'must be a port number from 1 to 65535')];
    const isTaken = entries.slice(0, index).some(([, earlier]) => earlier === port);
    const taken = unless(!isTaken, at, `port ${port} is already used by another door entry`);
    return [...unknown, ...taken];
  });
};

const mockShapeProblems = (api: string, mock: unknown, services: Entries): readonly Problem[] => {
  const at = `mocks.${api}`;
  if (!NAME.test(api)) return [problem(at, 'is not a valid API name')];
  if (!isRecord(mock) || !(String(mock['service']) in services)) {
    const message = `must name a service of the simulation that runs the mock for "${api}"`;
    return [problem(`${at}.service`, message)];
  }
  if (!isPort(mock['port'])) {
    return [problem(`${at}.port`, 'must be a port number from 1 to 65535')];
  }
  const spec = mock['spec'];
  return unless(
    spec === undefined || isPath(spec),
    `${at}.spec`,
    'must be a path inside the project',
  );
};

const mockEnvProblems = (api: string, mock: unknown, services: Entries): readonly Problem[] => {
  const env = isRecord(mock) && isRecord(mock['env']) ? mock['env'] : {};
  return Object.entries(env)
    .filter(
      ([service, key]) => !(service in services && typeof key === 'string' && ENV_KEY.test(key)),
    )
    .map(([service]) =>
      problem(
        `mocks.${api}.env.${service}`,
        'must name a service of the simulation and an environment key',
      ),
    );
};

export const mocksProblems = (mocks: unknown, services: Entries): readonly Problem[] => {
  const isFine = mocks === undefined || isRecord(mocks);
  const entries = Object.entries(isRecord(mocks) ? mocks : {});
  return [
    ...unless(isFine, 'mocks', 'must be an object with one entry per mocked API'),
    ...entries.flatMap(([api, mock]) => [
      ...mockShapeProblems(api, mock, services),
      ...mockEnvProblems(api, mock, services),
    ]),
  ];
};
