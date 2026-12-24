// What one mocked API adds to sim.json and to the overlay.
import { isRecord } from '../../kernel';
import { propertyOf } from '../scenarios/property';
import { MOCK_IMAGE } from './compose';
import type { MockArg } from './init-args';

const MOCK_PORT = 8080;

type OverlayServices = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

const serviceOf = (api: string): string => `mock-${api}`;
const addressOf = (api: string): string => `http://${serviceOf(api)}:${MOCK_PORT}`;

export const mockEntry = ({ api, spec, service, envKey }: MockArg): object => ({
  service: serviceOf(api),
  port: MOCK_PORT,
  spec,
  ...(service ? { env: { [service]: envKey } } : {}),
});

const mockService = (api: string): Readonly<Record<string, unknown>> => ({
  image: MOCK_IMAGE,
  volumes: [`./sim/mocks/${api}:/home/wiremock:ro`],
  healthcheck: {
    test: ['CMD', 'curl', '-sf', `http://localhost:${MOCK_PORT}/__admin/health`],
    interval: '3s',
    timeout: '3s',
    retries: 20,
  },
  networks: ['sealed'],
});

// The service that reads the address waits for the mock and is told where it is.
const told = (entry: Readonly<Record<string, unknown>>, { api, envKey }: MockArg): object => {
  const environment = propertyOf(entry, 'environment');
  return {
    ...entry,
    environment: {
      ...(isRecord(environment) ? environment : {}),
      [String(envKey)]: addressOf(api),
    },
    depends_on: { [serviceOf(api)]: { condition: 'service_healthy' } },
  };
};

export const withMock = (overlay: OverlayServices, mock: MockArg): OverlayServices => {
  const added = { ...overlay, [serviceOf(mock.api)]: mockService(mock.api) };
  const { service } = mock;
  if (!service || !Object.hasOwn(added, service)) return added;
  return { ...added, [service]: { ...told(added[service] ?? {}, mock) } };
};

export const handNote = (
  overlay: OverlayServices,
  { api, service }: MockArg,
  file: string | undefined,
): readonly string[] => {
  if (!service || Object.hasOwn(overlay, service)) return [];
  return [
    `${service} is not a service of ${file ?? 'the simulation'}: point it at ${addressOf(api)} ` +
      'by hand',
  ];
};
