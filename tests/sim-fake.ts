// Test tooling for the sim tests: a stateful fake of the docker command line, and the inspect output recorded from a real
// `docker compose create` of examples/orders (trimmed to the fields the seal reads).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DOOR_DIGEST } from '../src/sim';

const RECORDED = JSON.parse(
  readFileSync(fileURLToPath(new URL('./fixtures/sim-inspect.json', import.meta.url)), 'utf8'),
);
export const clone = (v) => JSON.parse(JSON.stringify(v));
export const recorded = () => clone(RECORDED);
export const MANIFEST = {
  version: 1,
  name: 'orders',
  compose: ['docker-compose.yml'],
  services: { app: { health: 'healthcheck' } },
  door: { app: 3000 },
  timeoutSeconds: 1,
};
const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
const service = (c) => c.Config.Labels['com.docker.compose.service'];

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
} = {}) {
  const { containers, network } = project
    ? JSON.parse(JSON.stringify(RECORDED).replaceAll('pp-sim-0281ab21', project))
    : recorded();
  if (mutate) mutate({ containers, network });
  containers.forEach((c) => (c.Id = `id-${service(c)}`));
  const calls = [];
  const gone = new Set();
  const created: string[] = [];
  // A start, then the look that first showed what it started.
  const warm: ('started' | 'seen')[] = [];
  const made = () => created.length > 0;
  const live = () => (made() ? containers.filter((c) => !gone.has(c.Id)) : []);
  const fn = (args) => {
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
        c.State = {
          Status: 'running',
          ExitCode: 0,
          ...(noHealth && service(c) === 'app'
            ? {}
            : { Health: { Status: service(c) === 'app' ? health : 'healthy' } }),
        };
        if (service(c) === 'app' && exitCode !== null)
          c.State = { Status: 'exited', ExitCode: exitCode };
        if (service(c) === 'door')
          c.NetworkSettings.Ports = { '3000/tcp': [{ HostIp: '127.0.0.1', HostPort: '34567' }] };
      }
      warm.push('started');
      afterStart?.({ containers, network });
      return ok();
    }
    return { status: 1, stdout: '', stderr: `fake docker does not know: ${line}` };
  };
  return { fn, calls, containers, network, started: () => containers.some((c) => c.State?.Status) };
}
