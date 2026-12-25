// What `sim init` knows of a service: from the project's compose file, or from what the stack scan
// found when there is none.
import { isRecord } from '../../kernel';
import { propertyOf } from '../scenarios/property';
import { OVERLAY } from './manifest-types';
import INFRA from './infra.json' with { type: 'json' };

export type Named = readonly [string, Readonly<Record<string, unknown>>];

export type Drafted = {
  // For sim.json.
  readonly services: readonly Named[];
  // For the overlay.
  readonly overlay: readonly Named[];
  readonly door: readonly (readonly [string, number])[];
  readonly notes: readonly string[];
};

const healthOf = (service: unknown): string | undefined => {
  if (propertyOf(service, 'healthcheck')) return 'healthcheck';
  return propertyOf(service, 'restart') === 'no' ? 'exit0' : undefined;
};

const publishedOf = (service: unknown): unknown => {
  const ports = propertyOf(service, 'ports') ?? [];
  if (!Array.isArray(ports)) throw new TypeError('a service of the compose file has no port list');
  return ports.find((port: unknown) => propertyOf(port, 'published'));
};

const neededBy = (model: readonly (readonly [string, unknown])[]): ReadonlySet<string> =>
  new Set(
    model.flatMap(([, service]) => {
      if (service === null) throw new TypeError('the compose file holds an empty service');
      return Object.keys(propertyOf(service, 'depends_on') ?? {});
    }),
  );

export const fromCompose = (model: object, file: string): Drafted => {
  const listed = Object.entries(model);
  const needed = neededBy(listed);
  return {
    services: listed.map(([name, service]) => {
      const health = healthOf(service);
      return [name, health ? { health } : {}];
    }),
    overlay: listed.map(([name]) => [name, { networks: ['sealed'] }]),
    // A service another one needs is not a way in.
    door: listed.flatMap(([name, service]) => {
      const published = publishedOf(service);
      if (!published || needed.has(name)) return [];
      return [[name, Number(propertyOf(published, 'target'))]];
    }),
    notes: listed
      .filter(([, service]) => !healthOf(service))
      .map(
        ([name]) =>
          `${name} has no health check in ${file}: add one there, or set ` +
          `services.${name}.health in sim.json`,
      ),
  };
};

const KEPT: ReadonlySet<unknown> = new Set(['database', 'cache', 'queue']);

const imageOf = (name: unknown): unknown =>
  Object.hasOwn(INFRA, String(name)) ? propertyOf(INFRA, String(name)) : undefined;

const infraService = (image: unknown): Readonly<Record<string, unknown>> => {
  const command = propertyOf(image, 'command');
  const environment = propertyOf(image, 'env');
  const healthcheck = {
    test: propertyOf(image, 'health'),
    interval: '3s',
    timeout: '5s',
    retries: 20,
  };
  return {
    image: propertyOf(image, 'image'),
    ...(command ? { command } : {}),
    ...(isRecord(environment) ? { environment } : {}),
    healthcheck,
    networks: ['sealed'],
  };
};

export const fromStack = (entries: readonly unknown[]): Drafted => {
  const wanted = entries.filter((entry) => KEPT.has(propertyOf(entry, 'kind')));
  const names = wanted.map((entry) => String(propertyOf(entry, 'name')));
  const known = names.flatMap((name) => {
    const image = imageOf(name);
    return image ? [[name, image] as const] : [];
  });
  return {
    services: known.map(([name]) => [name, { health: 'healthcheck' }]),
    overlay: known.map(([name, image]) => [name, infraService(image)]),
    door: [],
    notes: names
      .filter((name) => !imageOf(name))
      .map(
        (name) =>
          `no image is known for ${name}: add its service to ${OVERLAY} and sim.json by hand`,
      ),
  };
};
