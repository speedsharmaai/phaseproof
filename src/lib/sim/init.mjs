import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { readJson, ppPath } from '../project.mjs';
import { closedState } from '../../gate/io/index.ts';
import { sentence } from '../../hosts/index.ts';
import { dockerSync } from './docker.mjs';
import { MOCK_IMAGE, doorSpec } from './compose.mjs';
import { MANIFEST, OVERLAY, checkManifest, formatProblems } from './manifest.mjs';
import { parseSpec, stubsFromSpec, writeStubs } from './mocks.mjs';
import INFRA from './infra.json' with { type: 'json' };

const COMPOSE_FILES = ['docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml'];
const MOCK_PORT = 8080;

export class InitRefusal extends Error {}
const refuse = (m) => {
  throw new InitRefusal(m);
};

const dollars = (s) => s.replaceAll('$', '$$$$');
const key = (k) => (/^[\w.-]+$/.test(k) ? k : JSON.stringify(k));

export function yamlOf(value, depth = 0) {
  const pad = '  '.repeat(depth);
  return Object.entries(value).map(([k, v]) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) return `${pad}${key(k)}:\n${yamlOf(v, depth + 1)}`;
    return `${pad}${key(k)}: ${JSON.stringify(v, (_k, x) => (typeof x === 'string' ? dollars(x) : x))}\n`;
  }).join('');
}

function parseMocks(args) {
  const mocks = [];
  for (let i = 0; i < args.length; i++) {
    const m = args[i] === '--mock' ? /^([A-Za-z0-9_-]+)=([^@]+?)(?:@(.+)\.([A-Za-z_]\w*))?$/.exec(args[++i] ?? '') : null;
    if (!m) refuse('usage: phaseproof sim init [--mock <api>=<openapi file>@<service>.<ENV_KEY>]...');
    mocks.push({ api: m[1], spec: m[2], service: m[3], envKey: m[4] });
  }
  return mocks;
}

function composeModel(root, file) {
  const r = dockerSync(root, ['compose', '--project-directory', root, '-f', join(root, file), 'config', '--format', 'json']);
  if (r.status !== 0) refuse(`docker could not read ${file}: ${r.stderr.trim().split('\n').slice(-3).join(' ')}. Fix that file, or start Docker if it is not running`);
  return JSON.parse(r.stdout).services ?? {};
}

const entries = (o) => Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`);
export const prettyManifest = (m) => `{\n${Object.entries(m).map(([k, v]) => `  ${JSON.stringify(k)}: ${v && typeof v === 'object' && !Array.isArray(v) ? `{\n    ${entries(v).join(',\n    ')}\n  }` : JSON.stringify(v)}`).join(',\n')}\n}\n`;

// Answers the gate's reason when code is closed, and writes nothing then.
export function initSim(root, args, out) {
  const closed = closedState(root);
  if (closed) return closed;
  if (existsSync(join(root, 'sim'))) refuse('sim/ already exists, so nothing was written. Init never overwrites it; remove the folder first if you want a fresh start');
  const stack = readJson(ppPath(root, 'stack.json'), null);
  if (!stack || !Array.isArray(stack.entries)) refuse('.phaseproof/stack.json was not found. Run phaseproof stack first, so init knows what the project talks to');
  const mocks = parseMocks(args);
  const notes = [];

  const file = COMPOSE_FILES.find((f) => existsSync(join(root, f)));
  const model = file ? composeModel(root, file) : {};
  const services = {};
  const overlay = {};
  const needed = new Set(Object.values(model).flatMap((s) => Object.keys(s.depends_on ?? {})));
  const door = {};
  for (const [name, s] of Object.entries(model)) {
    const health = s.healthcheck ? 'healthcheck' : s.restart === 'no' ? 'exit0' : undefined;
    services[name] = health ? { health } : {};
    if (!health) notes.push(`${name} has no health check in ${file}: add one there, or set services.${name}.health in sim.json`);
    overlay[name] = { networks: ['sealed'] };
    const published = (s.ports ?? []).find((p) => p.published);
    if (published && !needed.has(name)) door[name] = published.target;
  }
  if (!file) {
    for (const e of stack.entries.filter((x) => ['database', 'cache', 'queue'].includes(x.kind))) {
      const i = INFRA[e.name];
      if (!i) {
        notes.push(`no image is known for ${e.name}: add its service to ${OVERLAY} and sim.json by hand`);
        continue;
      }
      services[e.name] = { health: 'healthcheck' };
      overlay[e.name] = { image: i.image, ...(i.command ? { command: i.command } : {}), ...(i.env ? { environment: i.env } : {}), healthcheck: { test: i.health, interval: '3s', timeout: '5s', retries: 20 }, networks: ['sealed'] };
    }
  }

  const mockEntries = {};
  for (const m of mocks) {
    const specFile = join(root, m.spec);
    if (!existsSync(specFile) || m.spec.split(/[\\/]/).includes('..')) refuse(`the spec ${m.spec} for ${m.api} is not a file inside the project`);
    let stubs;
    try {
      stubs = stubsFromSpec(parseSpec(readFileSync(specFile, 'utf8')));
    } catch (e) {
      refuse(`cannot read ${m.spec}: ${e.message}`);
    }
    if (!stubs.length) refuse(`${m.spec} lists no operations, so there is nothing to mock for ${m.api}`);
    const svc = `mock-${m.api}`;
    mockEntries[m.api] = { service: svc, port: MOCK_PORT, spec: m.spec, ...(m.service ? { env: { [m.service]: m.envKey } } : {}) };
    services[svc] = { health: 'healthcheck' };
    overlay[svc] = { image: MOCK_IMAGE, volumes: [`./sim/mocks/${m.api}:/home/wiremock:ro`], healthcheck: { test: ['CMD', 'curl', '-sf', `http://localhost:${MOCK_PORT}/__admin/health`], interval: '3s', timeout: '3s', retries: 20 }, networks: ['sealed'] };
    if (m.service && overlay[m.service]) {
      overlay[m.service].environment = { ...overlay[m.service].environment, [m.envKey]: `http://${svc}:${MOCK_PORT}` };
      overlay[m.service].depends_on = { [svc]: { condition: 'service_healthy' } };
    } else if (m.service) notes.push(`${m.service} is not a service of ${file ?? 'the simulation'}: point it at http://${svc}:${MOCK_PORT} by hand`);
    const names = [...(stack.candidates ?? []).map((c) => c.key)];
    writeStubs(join(root, 'sim', 'mocks', m.api), stubs, names);
  }
  for (const e of stack.entries.filter((x) => x.kind === 'outside API' && !mocks.some((m) => m.api === x.name))) notes.push(`${e.name} is an outside API with no mock yet: phaseproof sim init --mock ${e.name}=<openapi file>@<service>.<ENV_KEY> on a fresh sim/, or add a stub folder by hand`);
  if (!Object.keys(door).length) notes.push('no service publishes a port, so door is empty: name the service and port the host should reach in sim.json');

  const spec = doorSpec(door);
  overlay.door = {
    image: spec.image,
    entrypoint: spec.entrypoint,
    environment: { DOOR_CONF: spec.conf },
    ports: spec.ports.map((p) => `127.0.0.1::${p}`),
    healthcheck: spec.health,
    networks: ['sealed', 'front'],
  };
  const name = basename(root).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sim';
  const manifest = { version: 1, name, ...(file ? { compose: [file] } : {}), overlay: OVERLAY, services, door, ...(Object.keys(mockEntries).length ? { mocks: mockEntries } : {}) };

  const head = '# Written by phaseproof sim init. Every service sits on the sealed (internal) network; the door is the one way in.\n# phaseproof removes the published ports of every other service when it reads this file together with the compose file of the project.\n';
  mkdirSync(dirname(join(root, OVERLAY)), { recursive: true });
  writeFileSync(join(root, OVERLAY), `${head}${yamlOf({ services: overlay, networks: { sealed: { internal: true }, front: {} } })}`);
  writeFileSync(join(root, MANIFEST), prettyManifest(manifest));
  out(`wrote ${MANIFEST}, ${OVERLAY}${mocks.length ? ` and stubs under sim/mocks/${mocks.map((m) => m.api).join(', sim/mocks/')}` : ''}`);
  for (const n of notes) out(`  note: ${n}`);
  const problems = checkManifest(manifest);
  if (problems.length) out(`${formatProblems(problems)}\nsim up refuses until these are fixed.`);
  else out('next: read sim/, then run phaseproof sim up');
  return null;
}

// Keeps the old call until section 7, when the command words the reason itself.
export function simInit(root, args, out) {
  const closed = initSim(root, args, out);
  if (closed) refuse(sentence(closed));
}
