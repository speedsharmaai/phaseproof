// A project with a simulation, the fake docker it talks to, and a server where the sealed system's door would be.
import { createServer } from 'node:http';
import { join } from 'node:path';
import { FIXTURES } from './sandbox.mjs';
import { planned } from './projects.mjs';

export const MANIFEST = { version: 1, name: 'orders', compose: ['docker-compose.yml'], services: { app: { health: 'healthcheck' } }, door: { app: 3000 }, timeoutSeconds: 30 };
export const MOCKS = { mocks: { payments: { service: 'app', port: 8080 } } };

const ask = (status) => ({ kind: 'request', says: 'Ask if the service answers.', method: 'GET', path: '/health', expect: { status }, capture: { name: 'health', pick: { code: 'status' } } });
export const scenario = (status = 200) => ({ title: 'The service answers', why: 'People need it.', manual: ['Open /health.'], steps: [ask(status)] });

export async function fakeDocker(box, { status = () => 200, env = {} } = {}) {
  const server = createServer((req, res) => res.writeHead(status(box), { 'content-type': 'application/json' }).end('{"ok":true}'));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  box.closers.push(() => server.close());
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
