// A project with a simulation, the fake docker it talks to, and a server where the sealed system's door would be.
import { createServer } from 'node:http';
import { join } from 'node:path';
import { FIXTURES } from './sandbox.mjs';
import { planned } from './projects.mjs';

export const MANIFEST = { version: 1, name: 'orders', compose: ['docker-compose.yml'], services: { app: { health: 'healthcheck' } }, door: { app: 3000 }, timeoutSeconds: 30 };
export const MOCKS = { mocks: { payments: { service: 'app', port: 8080 } } };

const ask = (status) => ({ kind: 'request', says: 'Ask if the service answers.', method: 'GET', path: '/health', expect: { status }, capture: { name: 'health', pick: { code: 'status' } } });
export const scenario = (status = 200) => ({ title: 'The service answers', why: 'People need it.', manual: ['Open /health.'], steps: [ask(status)] });

export async function fakeDocker(box, { status = () => 200, body = { ok: true }, env = {} } = {}) {
  const server = createServer((req, res) => res.writeHead(status(box), { 'content-type': 'application/json' }).end(JSON.stringify(body)));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  box.closers.push(() => server.close());
  box.ports.push(server.address().port);
  box.fake('docker', 'docker.cjs');
  Object.assign(box.env, { FAKE_DOCKER_DIR: box.state, FAKE_DOCKER_INSPECT: join(FIXTURES, 'sim-inspect.json'), FAKE_DOOR_PORT: String(server.address().port), ...env });
}

export function simFiles(box, { manifest = {}, scope = '', scenarios = { health: scenario() } } = {}) {
  planned(box, { scope });
  box.put('docker-compose.yml', 'services:\n  app:\n    build: .\n');
  box.put('sim/sim.json', { ...MANIFEST, ...manifest });
  box.put('sim/compose.sim.yml', 'services: {}\n');
  for (const [name, content] of Object.entries(scenarios)) box.put(`sim/scenarios/${name}.json`, content);
  box.commit('simulation');
}

// The usual start: a fake docker, a simulation, and the owner's approval of the phase.
export const simProject = (options = {}) => async (box) => {
  await fakeDocker(box, options);
  simFiles(box, options);
  await box.must('scripts/phaseproof.mjs', { args: ['approve', '01'] });
};

// A browser on this machine, so no image is needed. It leaves one screenshot, the same on every run.
const SHOOT = `const fs = require('node:fs');
const shots = \`\${process.env.PP_OUT}/shots\`;
fs.mkdirSync(shots, { recursive: true });
fs.writeFileSync(\`\${shots}/front.png\`, 'a picture of the front page');
const verdict = process.env.PP_MODE === 'compare' ? 'same' : 'written';
fs.writeFileSync(\`\${shots}/index.json\`, JSON.stringify([{ name: 'front', file: 'front.png', verdict }]));
`;

const PLAYWRIGHT = '1.65.2';
export const PLANTED = { password: 'planted-Passw0rd-7431', bearer: 'plantedBearer99aa11bb22' };
const HOST_BROWSER = { playwright: PLAYWRIGHT, app: { service: 'web', port: 3000 }, mode: 'host', command: ['node', 'shoot.cjs'] };
const secretStep = { kind: 'request', says: 'Sign in.', method: 'GET', path: '/health', headers: { authorization: `Bearer ${PLANTED.bearer}` }, expect: { status: 200 }, capture: { name: 'login', pick: { password: 'json.password' } } };
const lookStep = { kind: 'browser', says: 'Look at the front page.', test: 'front.spec.mjs' };

// A phase with a secret in what the app answers and a browser step, for the report to clean and to show.
export async function reportProject(box) {
  await fakeDocker(box, { body: { ok: true, password: PLANTED.password }, env: { FAKE_SERVICE: 'web' } });
  simFiles(box, { manifest: { services: { web: { health: 'healthcheck' } }, door: { web: 3000 }, browser: HOST_BROWSER }, scenarios: { look: { ...scenario(), steps: [secretStep, lookStep] } } });
  box.put('docker-compose.yml', 'services:\n  web:\n    build: .\n');
  box.put('sim/browser/shoot.cjs', SHOOT);
  box.put('sim/browser/front.spec.mjs', '// the test\n');
  box.put('sim/browser/package.json', { devDependencies: { '@playwright/test': PLAYWRIGHT } });
  box.put('sim/browser/package-lock.json', { packages: { 'node_modules/@playwright/test': { version: PLAYWRIGHT } } });
  box.commit('browser');
  await box.must('scripts/phaseproof.mjs', { args: ['approve', '01'] });
}
