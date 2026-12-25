import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { put, tempProject } from './helpers.mjs';
import * as sim from './internals/sim/run.mjs';

const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });

const machine = (root, answer) => {
  const calls = [];
  const docker = {
    program: () => 'docker',
    sync: (args) => {
      calls.push(args.join(' '));
      return answer(args) ?? ok();
    },
    run: async (args, options) => {
      calls.push(args.join(' '));
      return answer(args, options) ?? ok();
    },
  };
  return { root, docker, calls };
};

test('a journal gives each request its method, url and status, and refuses a list that is not one', () => {
  const text = JSON.stringify({ requests: [{ request: { method: 'GET', url: '/a' }, responseDefinition: { status: 404 } }, {}] });
  assert.deepEqual(sim.parseJournal(text), [
    { method: 'GET', url: '/a', status: 404 },
    { method: '?', url: '?', status: null },
  ]);
  assert.deepEqual(sim.journalRequests('{}'), []);
  assert.throws(() => sim.parseJournal('<html>'));
  assert.throws(() => sim.parseJournal('null'));
  assert.throws(() => sim.parseJournal('{"requests":"many"}'));
  assert.throws(() => sim.parseJournal('{"requests":[null]}'));
});

test('a refusal is a SimRefusal with the message', () => {
  assert.throws(() => sim.refuse('no'), (error) => error instanceof sim.SimRefusal && error.message === 'no');
});

const box = (service, State) => ({ Id: `id-${service}`, Config: { Labels: { 'com.docker.compose.service': service } }, State });
const healthy = { Status: 'running', Health: { Status: 'healthy' } };
const manifest = { services: { app: {}, job: { health: 'exit0' } } };
const verdict = (app, job = { Status: 'exited', ExitCode: 0 }, door = healthy) =>
  sim.readiness(manifest, [app && box('app', app), box('job', job), box('door', door)].filter(Boolean));

test('readiness names the first service that will never be up, and the first still on its way', () => {
  assert.deepEqual(verdict(healthy), { fatal: null, waiting: null });
  assert.equal(verdict(null).fatal.why, 'was not created by docker compose');
  assert.equal(verdict({ Status: 'dead', ExitCode: 3 }).fatal.why, 'stopped with exit code 3');
  assert.equal(verdict({ Status: 'running' }).fatal.why, 'has no health check in its compose definition, but sim.json says it has one');
  assert.equal(verdict({ Status: 'created' }).waiting.state, 'created');
  assert.equal(verdict({ Status: 'running', Health: { Status: 'starting' } }).waiting.state, 'starting');
  assert.equal(verdict(healthy, { Status: 'exited', ExitCode: 1 }).fatal.why, 'exited with code 1');
  assert.equal(verdict(healthy, { Status: 'running' }).waiting.service, 'job');
});

test('status words a fault, the last run, the end of a run and a container', () => {
  assert.equal(sim.faultText({ action: 'kill', service: 'app', since: 'now' }), 'kill app (since now, scenario none)');
  assert.equal(sim.faultText({ action: 'down', api: 'pay', since: 'now', scenario: 's' }), 'down the pay mock (since now, scenario s)');
  assert.throws(() => sim.faultText(null));
  assert.equal(sim.lastRunText(null), 'no run is recorded');
  assert.equal(sim.lastRunText({ sealed: true, at: 't' }), 'last run: sealed at t');
  assert.equal(sim.lastRunText({ at: 't', reasons: ['a', 'b'] }), 'last run: not sealed at t: a; b');
  assert.match(sim.lastRunText({ interrupted: 't' }), /^last run: interrupted at t, before it finished/);
  const services = [{ service: 'app', state: 'running', health: 'unhealthy' }, { service: 'job', state: 'exited', health: null }];
  assert.equal(sim.wholeText({ services, faults: 2 }), 'at the end of the last run: 2 services, NOT healthy: app (unhealthy); 2 faults still active');
  assert.equal(sim.wholeText({ services: [], faults: 0 }), 'at the end of the last run: 0 services, all healthy; no active faults');
  assert.throws(() => sim.wholeText({ services: 'x' }));
  assert.equal(sim.containerLine(box('app', healthy)), '  app              running (healthy)');
  assert.equal(sim.containerLine(box('job', { Status: 'exited', ExitCode: 2 })), '  job              exited (exit 2)');
});

test('only the record of this run is marked as interrupted', (t) => {
  const root = tempProject(t);
  sim.markInterrupted(root, 'mine');
  assert.equal(existsSync(sim.recordFile(root)), false);
  const journal = sim.openJournal(root, 'p', 'mine');
  journal.note({ reasons: ['a'] });
  journal.note({ sealed: true });
  journal.save({ reasons: ['b'] });
  sim.markInterrupted(root, 'other');
  const saved = () => JSON.parse(readFileSync(sim.recordFile(root), 'utf8'));
  assert.equal(saved().interrupted, undefined);
  sim.markInterrupted(root, 'mine');
  assert.ok(saved().interrupted);
  assert.deepEqual(saved().reasons, ['b']);
  assert.equal(journal.record().sealed, true);
  assert.deepEqual(Object.keys(saved()), ['run', 'phase', 'project', 'at', 'sealed', 'network', 'containers', 'reasons', 'probe', 'interrupted']);
});

test('the note taken after a run holds how each service ended and the faults still on', (t) => {
  const root = tempProject(t);
  put(root, '.phaseproof/runs/sim-faults.json', '[{}]');
  assert.equal(sim.activeFaults(root).length, 1);
  const m = machine(root, (args) => (args[0] === 'ps' ? ok('a\n') : ok(JSON.stringify([box('app', healthy)]))));
  const after = sim.noteAfter(m, 'p');
  assert.deepEqual(after.services, [{ service: 'app', state: 'running', health: 'healthy' }]);
  assert.equal(after.faults, 1);
  assert.equal(JSON.parse(readFileSync(sim.recordFile(root), 'utf8')).after.faults, 1);
});

test('teardown removes the probe, then what carries the project label, and the files with the keys', (t) => {
  const root = tempProject(t);
  put(root, '.phaseproof/runs/sim-faults.json', '[]');
  put(root, `.phaseproof/cache/${sim.composeFile(root).split(/[\\/]/).pop()}`, '{}');
  const found = { ps: 'c1\nc2\n', network: 'n1\n', volume: '' };
  const m = machine(root, (args) => (args.includes('-q') ? ok(found[args[0]]) : ok()));
  assert.deepEqual(sim.teardown(m, 'p'), { containers: 2, networks: 1, volumes: 0 });
  const filter = '--filter label=com.docker.compose.project=p';
  assert.match(m.calls[0], /^rm -f -v \S*p\S*$/);
  assert.deepEqual(m.calls.slice(1), [
    `ps -a -q ${filter}`,
    'rm -f -v c1 c2',
    `network ls -q ${filter}`,
    'network rm n1',
    `volume ls -q ${filter}`,
  ]);
  assert.equal(existsSync(sim.faultFile(root)), false);
  assert.equal(existsSync(sim.composeFile(root)), false);
});

test('sim down says what it removed, and refuses when something is left', (t) => {
  const root = tempProject(t);
  const said = [];
  sim.simDown(machine(root, () => ok()), (line) => said.push(line));
  assert.match(said[0], /^sim down: removed 0 containers, 0 networks and 0 volumes of /);
  const stuck = machine(root, (args) => (args[0] === 'ps' ? ok('c1\n') : ok()));
  assert.throws(() => sim.simDown(stuck, () => {}), /1 container of \S+ could not be removed/);
});
