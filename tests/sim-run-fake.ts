// Test tooling for sim run and sim compare: a git project with sim/, a local server standing in for the door, and the fake docker from
// sim-fake.ts with the commands a run adds (compose exec, image inspect, the rendered model with a build section).
import { createServer, type IncomingMessage } from 'node:http';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import type { DockerResult } from '../src/sim';
import { commitAll, git, gitProject, parsed, put, tempProject } from './helpers';
import { MANIFEST, clone, fakeDocker, type Fake, type FakeOptions } from './sim-fake';
import { benchOf, type Bench, type FakeCall } from './bench';
import { isRecord, setField } from '../src/kernel';
import { projectName } from '../src/sim/io';

type Step = Readonly<Record<string, unknown>>;

const ok = (stdout = ''): DockerResult => ({ status: 0, stdout, stderr: '' });
export const request = (path: string, extra: Step = {}): Step => ({
  kind: 'request',
  says: 'Ask.',
  method: 'GET',
  path,
  ...extra,
});
export type ScenarioFile = { readonly steps: readonly Step[]; readonly [field: string]: unknown };

export const scenario = (steps: readonly Step[], extra: Step = {}): ScenarioFile => ({
  title: 'T',
  why: 'W',
  manual: ['m'],
  steps,
  ...extra,
});
export const HEALTH = scenario([
  request('/health', {
    expect: { status: 200 },
    capture: { name: 'health', pick: { code: 'status' } },
  }),
]);

export type Rig = {
  created: number;
  readonly hits: (string | undefined)[];
  readonly calls: string[];
  readonly models: Readonly<Record<string, unknown>>[];
  readonly present: Set<string>;
  mutate: ((url: string | undefined) => void) | null;
  failOn: RegExp | null;
  fake: Fake;
  readonly root: string;
  readonly fn: (args: readonly string[]) => DockerResult;
  readonly bench: Bench;
};

type Reply = { readonly status?: number; readonly body: unknown };

export type RigOptions = {
  readonly scenarios?: Readonly<Record<string, unknown>>;
  readonly door?: (req: IncomingMessage, rig: Rig) => Reply | undefined;
  readonly approve?: boolean;
  readonly manifest?: object;
  readonly scope?: string;
  readonly link?: boolean;
  readonly files?: Readonly<Record<string, string>>;
  readonly fakeOptions?: FakeOptions;
  readonly wrap?: (
    base: (args: readonly string[]) => DockerResult,
    root: string,
    signal: () => AbortSignal,
  ) => FakeCall;
};

// door(req, rig): the reply of the stand-in door. rig.created counts `compose create` calls, so it says which run this is.
export async function simRig(
  t: Pick<TestContext, 'after'>,
  {
    scenarios = { health: HEALTH },
    door,
    approve = true,
    manifest = {},
    scope = '',
    link = false,
    files = {},
    fakeOptions = {},
    wrap,
  }: RigOptions = {},
): Promise<Rig> {
  const main = gitProject(t);
  const root = link ? join(tempProject(t), 'linked') : main;
  put(main, 'src/a.js', 'one\n');
  put(
    main,
    'phases/phase-01-auth/scope.md',
    `# Phase 01\n\n**Goal:** log in\n\n**Done when:** a user can log in\n\n${scope}\n`,
  );
  put(
    main,
    'sim/sim.json',
    JSON.stringify({ ...clone(MANIFEST), timeoutSeconds: 30, ...manifest }),
  );
  put(main, 'sim/compose.sim.yml', 'services: {}\n');
  for (const [name, sc] of Object.entries(scenarios))
    put(main, `sim/scenarios/${name}.json`, JSON.stringify(sc));
  for (const [rel, text] of Object.entries(files)) put(main, rel, text);
  commitAll(main);
  if (link) {
    git(main, 'worktree', 'add', '--detach', root);
    cpSync(join(main, '.phaseproof'), join(root, '.phaseproof'), { recursive: true });
  }
  const server = createServer((req, res) => {
    rig.hits.push(req.url);
    rig.mutate?.(req.url);
    const r = door?.(req, rig) ?? { body: { ok: true } };
    res
      .writeHead(r.status ?? 200, { 'content-type': 'application/json' })
      .end(JSON.stringify(r.body));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => void server.close());
  const make = (): Fake =>
    fakeDocker({
      project: projectName(root),
      ...fakeOptions,
      afterStart: ({ containers }) => {
        const box = containers.find(
          (c) => c.Config.Labels['com.docker.compose.service'] === 'door',
        );
        const address = server.address();
        if (!box || address === null || typeof address === 'string') throw new Error('no door');
        setField(box.NetworkSettings, 'Ports', {
          '3000/tcp': [{ HostIp: '127.0.0.1', HostPort: String(address.port) }],
        });
      },
    });
  const fn = (args: readonly string[]): DockerResult => {
    const line = args.join(' ');
    rig.calls.push(line);
    if (rig.failOn?.test(line)) return { status: 1, stdout: '', stderr: 'refused by the test' };
    if (args[0] === 'compose' && args.includes('config'))
      return ok(
        JSON.stringify({
          services: {
            app: {
              build: { context: root, dockerfile: 'Dockerfile' },
              ports: [{ target: 3000, published: '3000' }],
            },
            payments: { build: { context: root, dockerfile: 'Dockerfile' } },
            door: { ports: [{ target: 3000 }] },
          },
        }),
      );
    if (args[0] === 'compose' && args.includes('create')) {
      setField(rig, 'created', rig.created + 1);
      setField(rig, 'fake', make());
      const model = args[args.indexOf('-f', args.indexOf('--project-directory')) + 1];
      rig.models.push(parsed(readFileSync(`${model}`, 'utf8'), isRecord));
    }
    if (args[0] === 'compose' && args.includes('exec')) return ok('');
    if (args[0] === 'image' && args[1] === 'inspect' && args[2] === '--format')
      return rig.present.has(`${args[4]}`)
        ? ok('sha256:supplied')
        : { status: 1, stdout: '', stderr: 'no such image' };
    return rig.fake.fn(args);
  };
  const bench: Bench = benchOf(wrap ? wrap(fn, root, () => bench.stopper.signal()) : fn);
  const rig: Rig = {
    created: 0,
    hits: [],
    calls: [],
    models: [],
    present: new Set(),
    mutate: null,
    failOn: null,
    fake: make(),
    root,
    fn,
    bench,
  };
  if (approve) {
    const r = bench.cli(root, 'approve', '01');
    if (r.code !== 0) throw new Error(r.err);
  }
  return rig;
}

export const edit = (root: string, rel: string, text: string): void =>
  writeFileSync(join(root, rel), text);
