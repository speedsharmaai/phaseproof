#!/usr/bin/env node
// A `docker` that keeps its containers in a file. FAKE_DOCKER_DIR holds the state, FAKE_DOCKER_INSPECT what inspect answers,
// FAKE_DOOR_PORT where the test's own server listens.
const fs = require('node:fs');

const args = process.argv.slice(2);
const input = () => {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
};
fs.appendFileSync(process.env.FAKE_CALLS, `${JSON.stringify({ program: 'docker', args, stdin: input() })}\n`);
// FAKE_SERVICE gives the app service another name: a browser is refused one that it opens over https.
const SERVICE = process.env.FAKE_SERVICE ?? 'app';
const stateFile = `${process.env.FAKE_DOCKER_DIR}/docker.json`;
const load = () => (fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : { containers: [], network: null });
// `compose start` runs while phaseproof is already looking, so the state is replaced whole and never read half written.
const save = (state) => {
  fs.writeFileSync(`${stateFile}.${process.pid}`, JSON.stringify(state));
  fs.renameSync(`${stateFile}.${process.pid}`, stateFile);
};
const say = (text) => process.stdout.write(`${text}\n`);
const has = (word) => args.includes(word);
const after = (flag) => args[args.indexOf(flag) + 1];
const service = (c) => c.Config.Labels['com.docker.compose.service'];
const DOOR_DIGEST = 'sha256:2192246648c6f5e77d39051cc572201eca0eb006a4bad0347eeab4768415b682';

function create() {
  const text = fs.readFileSync(process.env.FAKE_DOCKER_INSPECT, 'utf8')
    .replaceAll('pp-sim-0281ab21', after('-p'))
    .replaceAll('"com.docker.compose.service":"app"', `"com.docker.compose.service":"${SERVICE}"`)
    .replaceAll('app:3000', `${SERVICE}:3000`);
  const { containers, network } = JSON.parse(text);
  for (const c of containers) c.Id = `id-${service(c)}`;
  save({ containers, network: process.env.FAKE_NOT_INTERNAL ? { ...network, Internal: false } : network });
}

function start() {
  const state = load();
  for (const c of state.containers) {
    c.State = { Status: 'running', ExitCode: 0, Health: { Status: 'healthy' } };
    if (service(c) === 'door') c.NetworkSettings.Ports = { '3000/tcp': [{ HostIp: '127.0.0.1', HostPort: process.env.FAKE_DOOR_PORT }] };
  }
  save({ ...state, awaiting: false });
}

// Once phaseproof has judged the seal it starts the containers and looks at them at once. A look that came first would
// print a line about waiting on some runs and not on others, so it is held until the start has happened.
function started() {
  for (let left = 500; left > 0 && load().awaiting && load().containers.length; left -= 1) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  return load();
}

// `sim init` asks about the project's own compose file, without a project name.
function config() {
  if (has('--images')) return say('nginx:test');
  const build = { context: after('--project-directory'), dockerfile: 'Dockerfile' };
  const door = { ports: [{ target: 3000 }] };
  if (!has('-p')) {
    return say(JSON.stringify({ services: { app: { build, depends_on: { db: {} }, healthcheck: { test: ['CMD', 'true'] }, ports: [{ target: 3000, published: '3000' }] }, db: { healthcheck: { test: ['CMD', 'true'] } } } }));
  }
  return say(JSON.stringify({ services: { [SERVICE]: { build, ports: [{ target: 3000, published: '3000' }] }, door } }));
}

function compose() {
  if (has('version')) return say('2.29.0');
  if (has('config')) return config();
  if (has('create')) return create();
  if (has('start')) return start();
  if (has('exec') && has('%{time_total}')) return say('0.001');
  if (has('exec') && args.at(-1).endsWith('/__admin/requests') && !has('DELETE')) return say('{"requests":[]}');
  if (has('exec')) return undefined;
  return unknown();
}

function unknown() {
  process.stderr.write(`fake docker does not know: ${args.join(' ')}\n`);
  process.exit(1);
}

function network() {
  const state = load();
  if (args[1] === 'ls') return say(state.network ? 'net' : '');
  if (args[1] === 'rm') return save({ ...state, network: null });
  if (state.network) {
    if (state.containers.some((c) => c.State?.Status !== 'running')) save({ ...state, awaiting: true });
    return say(JSON.stringify([state.network]));
  }
  process.stderr.write('Error: no such network\n');
  process.exit(1);
}

function image() {
  if (args[1] !== 'inspect') return unknown();
  if (args[2] !== '--format') return say(JSON.stringify([{ RepoDigests: args[2] === 'sha256:doorimg' ? [`nginx@${DOOR_DIGEST}`] : [], Config: { Env: [], User: '', WorkingDir: '' } }]));
  return say(args[3].includes('.Id') ? 'sha256:supplied' : 'arm64');
}

const commands = {
  version: () => (process.env.FAKE_DOCKER_DOWN ? unknown() : say('24.0.2')),
  compose,
  network,
  image,
  info: () => say(args.join(' ').includes('.ID') ? 'fake-daemon-0001' : 'aarch64'),
  context: () => say('unix:///fake/docker.sock'),
  volume: () => say(args[1] === 'inspect' ? '[]' : ''),
  run: () => say('https=blocked\ndns=blocked\nhost=blocked\ndoor=blocked\ncontrol=open'),
  logs: () => say('log one\nlog two'),
  pull: () => say('pulled'),
  ps: () => say(load().containers.map((c) => c.Id).join('\n')),
  rm: () => {
    const state = load();
    save({ ...state, containers: state.containers.filter((c) => !args.includes(c.Id)) });
  },
  inspect: () => say(JSON.stringify(started().containers.filter((c) => args.includes(c.Id)))),
};

(commands[args[0]] ?? unknown)();
