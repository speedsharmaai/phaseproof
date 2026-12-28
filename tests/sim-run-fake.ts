// Test tooling for sim run and sim compare: a git project with sim/, a local server standing in for the door, and the fake docker from
// sim-fake.ts with the commands a run adds (compose exec, image inspect, the rendered model with a build section).
import { createServer } from 'node:http';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { commitAll, git, gitProject, put, tempProject } from './helpers';
import { MANIFEST, clone, fakeDocker } from './sim-fake';
import { benchOf } from './bench';
import { projectName } from '../src/sim/io';

const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
export const request = (path, extra = {}) => ({
  kind: 'request',
  says: 'Ask.',
  method: 'GET',
  path,
  ...extra,
});
export const scenario = (steps, extra = {}) => ({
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

// door(req, state): the reply of the stand-in door. state.created counts `compose create` calls, so it says which run this is.
export async function simRig(
  t,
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
  } = {},
) {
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
  const state = {
    created: 0,
    hits: [],
    calls: [],
    models: [],
    present: new Set(),
    mutate: null,
    failOn: null,
  };
  const server = createServer((req, res) => {
    state.hits.push(req.url);
    state.mutate?.(req.url);
    const r = door?.(req, state) ?? { body: { ok: true } };
    res
      .writeHead(r.status ?? 200, { 'content-type': 'application/json' })
      .end(JSON.stringify(r.body));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const make = () =>
    fakeDocker({
      project: projectName(root),
      ...fakeOptions,
      afterStart: ({ containers }) => {
        const box = containers.find(
          (c) => c.Config.Labels['com.docker.compose.service'] === 'door',
        );
        box.NetworkSettings.Ports = {
          '3000/tcp': [{ HostIp: '127.0.0.1', HostPort: String(server.address().port) }],
        };
      },
    });
  const fakes = [make()];
  Object.assign(state, { fake: fakes[0], root });
  const fn = (args) => {
    const line = args.join(' ');
    state.calls.push(line);
    if (state.failOn?.test(line)) return { status: 1, stdout: '', stderr: 'refused by the test' };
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
      state.created++;
      fakes.push(make());
      state.fake = fakes.at(-1);
      state.models.push(
        JSON.parse(
          readFileSync(args[args.indexOf('-f', args.indexOf('--project-directory')) + 1], 'utf8'),
        ),
      );
    }
    if (args[0] === 'compose' && args.includes('exec')) return ok('');
    if (args[0] === 'image' && args[1] === 'inspect' && args[2] === '--format')
      return state.present.has(args[4])
        ? ok('sha256:supplied')
        : { status: 1, stdout: '', stderr: 'no such image' };
    return fakes.at(-1).fn(args);
  };
  state.fn = fn;
  const bench = benchOf(wrap ? wrap(fn, root, () => bench.stopper.signal()) : fn);
  Object.assign(state, { bench });
  if (approve) {
    const r = bench.cli(root, 'approve', '01');
    if (r.code !== 0) throw new Error(r.err);
  }
  return state;
}

export const edit = (root, rel, text) => writeFileSync(join(root, rel), text);
