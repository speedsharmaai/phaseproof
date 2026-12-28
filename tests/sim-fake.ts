// Test tooling for the sim tests: a stateful fake of the docker command line, and the inspect output recorded from a real
// `docker compose create` of examples/orders (trimmed to the fields the seal reads).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isRecord, setField } from '../src/kernel';
import { DOOR_DIGEST, type DockerResult } from '../src/sim';
import { isList, parsed } from './helpers';
import { isNumber, isText, listOfKind, mapOfKind, optional, shape } from './guards';

type State = { Status: string; ExitCode?: number; Health?: { Status: string } };

type PublishedPort = { HostIp: string; HostPort: string };

// The fields of `docker inspect` the tests read or change. They are open to change on purpose.
export type Container = {
  Id: string;
  Name: string;
  Image: string;
  Config: { Labels: Record<string, string>; Env: string[]; [field: string]: unknown };
  HostConfig: Record<string, unknown>;
  Mounts: Record<string, unknown>[];
  NetworkSettings: { Networks: Record<string, object>; Ports?: Record<string, PublishedPort[]> };
  State?: State;
};

export type Network = Record<string, unknown>;

export type Stack = { containers: Container[]; network: Network };

const isLabels = mapOfKind(isText);
const isTexts = listOfKind(isText);
const isRecords = listOfKind(isRecord);
const isMapOfRecords = mapOfKind(isRecord);
const isPorts = optional(mapOfKind(listOfKind(shape({ HostIp: isText, HostPort: isText }))));
const isState = optional(
  shape({
    Status: isText,
    ExitCode: optional(isNumber),
    Health: optional(shape({ Status: isText })),
  }),
);

export const isContainer = (value: unknown): value is Container =>
  isRecord(value) &&
  [value['Id'], value['Name'], value['Image']].every((field) => typeof field === 'string') &&
  isRecord(value['Config']) &&
  isLabels(value['Config']['Labels']) &&
  isTexts(value['Config']['Env']) &&
  isRecord(value['HostConfig']) &&
  isRecords(value['Mounts']) &&
  isRecord(value['NetworkSettings']) &&
  isMapOfRecords(value['NetworkSettings']['Networks']) &&
  isPorts(value['NetworkSettings']['Ports']) &&
  isState(value['State']);

const isStack = (value: unknown): value is Stack =>
  isRecord(value) &&
  isRecord(value['network']) &&
  isList(value['containers']) &&
  value['containers'].every(isContainer);

const RECORDED = readFileSync(
  fileURLToPath(new URL('./fixtures/sim-inspect.json', import.meta.url)),
  'utf8',
);
export const clone = <T>(value: T): T => structuredClone(value);
export const recorded = (): Stack => parsed(RECORDED, isStack);
export const MANIFEST = {
  version: 1,
  name: 'orders',
  compose: ['docker-compose.yml'],
  services: { app: { health: 'healthcheck' } },
  door: { app: 3000 },
  timeoutSeconds: 1,
};
const ok = (stdout = ''): DockerResult => ({ status: 0, stdout, stderr: '' });
const service = (c: Container): string | undefined => c.Config.Labels['com.docker.compose.service'];

export type FakeOptions = {
  readonly project?: string;
  readonly mutate?: ((stack: Stack) => unknown) | undefined;
  readonly afterStart?: (stack: Stack) => unknown;
  readonly health?: string;
  readonly exitCode?: number | null;
  readonly noHealth?: boolean;
  readonly doorDigest?: string;
  readonly doorBuild?: boolean;
  readonly probe?: string;
};

export type Fake = Stack & {
  readonly fn: (args: readonly string[]) => DockerResult;
  readonly calls: string[];
  readonly started: () => boolean;
};

export function fakeDocker({
  project,
  mutate,
  afterStart,
  health = 'healthy',
  exitCode = null,
  noHealth = false,
  doorDigest = DOOR_DIGEST,
  doorBuild = false,
  probe = 'https=blocked\ndns=blocked\nhost=blocked\ndoor=blocked\ncontrol=open\n',
}: FakeOptions = {}): Fake {
  const { containers, network } = project
    ? parsed(RECORDED.replaceAll('pp-sim-0281ab21', project), isStack)
    : recorded();
  if (mutate) mutate({ containers, network });
  containers.forEach((c) => setField(c, 'Id', `id-${service(c)}`));
  const calls: string[] = [];
  const gone = new Set<string>();
  const created: string[] = [];
  // A start, then the look that first showed what it started.
  const warm: ('started' | 'seen')[] = [];
  const made = () => created.length > 0;
  const live = () => (made() ? containers.filter((c) => !gone.has(c.Id)) : []);
  const stateOf = (c: Container): State => {
    if (service(c) !== 'app')
      return { Status: 'running', ExitCode: 0, Health: { Status: 'healthy' } };
    if (exitCode !== null) return { Status: 'exited', ExitCode: exitCode };
    return { Status: 'running', ExitCode: 0, ...(noHealth ? {} : { Health: { Status: health } }) };
  };
  const fn = (args: readonly string[]): DockerResult => {
    const line = args.join(' ');
    calls.push(line);
    if (args[0] === 'version') return ok('24.0.2');
    if (args[0] === 'image' && args.length === 3)
      return ok(
        JSON.stringify([
          {
            RepoDigests: args[2] === 'sha256:doorimg' ? [`nginx@${doorDigest}`] : [],
            Config: { Env: [], User: '', WorkingDir: '' },
          },
        ]),
      );
    if (args[0] === 'image') return ok('arm64');
    if (args[0] === 'info') return ok('aarch64');
    if (args[0] === 'run') return ok(probe);
    if (args[0] === 'logs') return ok('log one\nlog two');
    if (args[0] === 'network' && args[1] === 'inspect') return ok(JSON.stringify([network]));
    if (args[0] === 'network' && args[1] === 'ls')
      return ok(made() && !gone.has('net') ? 'net\n' : '');
    if (args[0] === 'network' && args[1] === 'rm') return (gone.add('net'), ok());
    if (args[0] === 'volume') return ok(args[1] === 'inspect' ? '[]' : '');
    if (args[0] === 'ps')
      return ok(
        live()
          .map((c) => c.Id)
          .join('\n'),
      );
    if (args[0] === 'rm') return (args.forEach((a) => gone.add(a)), ok());
    if (args[0] === 'inspect') {
      const found = live().filter((c) => args.includes(c.Id));
      const warming = warm.at(-1) === 'started';
      const shown = warming
        ? clone(found).map((c) =>
            service(c) === 'app' && c.State?.Health
              ? { ...c, State: { ...c.State, Health: { Status: 'starting' } } }
              : c,
          )
        : found;
      if (warming && found.some((c) => c.State?.Status)) warm.push('seen');
      return ok(JSON.stringify(shown));
    }
    if (args[0] === 'compose' && args.includes('config'))
      return ok(
        JSON.stringify({
          services: {
            app: { ports: [{ target: 3000, published: '3000' }] },
            door: { ports: [{ target: 3000 }], ...(doorBuild ? { build: { context: '/x' } } : {}) },
          },
        }),
      );
    if (args[0] === 'compose' && args.includes('create')) return (created.push(line), ok());
    if (args[0] === 'compose' && args.includes('start')) {
      for (const c of containers) {
        setField(c, 'State', stateOf(c));
        if (service(c) === 'door')
          setField(c.NetworkSettings, 'Ports', {
            '3000/tcp': [{ HostIp: '127.0.0.1', HostPort: '34567' }],
          });
      }
      warm.push('started');
      afterStart?.({ containers, network });
      return ok();
    }
    return { status: 1, stdout: '', stderr: `fake docker does not know: ${line}` };
  };
  return { fn, calls, containers, network, started: () => containers.some((c) => c.State?.Status) };
}
