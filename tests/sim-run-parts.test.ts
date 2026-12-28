import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parsed, put, tempProject } from './helpers';
import { parseJournal, journalRequests, SimRefusal } from '../src/sim';
import { refuse } from '../src/sim/environment/refusal';
import { readiness } from '../src/sim/environment/readiness';
import { faultText, lastRunText, wholeText, containerLine } from '../src/sim/environment/status';
import {
  markInterrupted,
  activeFaults,
  noteAfter,
  composeFile,
  teardown,
  faultFile,
  simDown,
} from '../src/sim/io';
import { recordFile } from '../src/sim/io/environment/records';
import { openJournal } from '../src/sim/io/environment/up-record';
import { field, isRecord, textValue } from '../src/kernel';
import type { DockerResult } from '../src/sim';
import { dig } from './guards';
import { machineWith, manifestOf } from './sim-calls';

const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });

type Answered = (args: readonly string[]) => DockerResult | null;

const machine = (root: string, answer: Answered) => {
  const calls: string[] = [];
  const docker = {
    sync: (args: readonly string[]) => {
      calls.push(args.join(' '));
      return answer(args) ?? ok();
    },
    run: async (args: readonly string[]) => {
      calls.push(args.join(' '));
      return answer(args) ?? ok();
    },
  };
  return { ...machineWith(root, docker), calls };
};

test('a journal gives each request its method, url and status, and refuses a list that is not one', () => {
  const text = JSON.stringify({
    requests: [{ request: { method: 'GET', url: '/a' }, responseDefinition: { status: 404 } }, {}],
  });
  assert.deepEqual(parseJournal(text), [
    { method: 'GET', url: '/a', status: 404 },
    { method: '?', url: '?', status: null },
  ]);
  assert.deepEqual(journalRequests('{}'), []);
  assert.throws(() => parseJournal('<html>'));
  assert.throws(() => parseJournal('null'));
  assert.throws(() => parseJournal('{"requests":"many"}'));
  assert.throws(() => parseJournal('{"requests":[null]}'));
});

test('a refusal is a SimRefusal with the message', () => {
  assert.throws(
    () => refuse('no'),
    (error) => error instanceof SimRefusal && error.message === 'no',
  );
});

const box = (service: string, State: object) => ({
  Id: `id-${service}`,
  Config: { Labels: { 'com.docker.compose.service': service } },
  State,
});
const healthy = { Status: 'running', Health: { Status: 'healthy' } };
const manifest = manifestOf({
  services: { app: { health: 'healthcheck' }, job: { health: 'exit0' } },
});
const verdict = (
  app: object | null,
  job: object = { Status: 'exited', ExitCode: 0 },
  door: object = healthy,
) =>
  readiness(
    manifest,
    [app && box('app', app), box('job', job), box('door', door)].filter((each) => each !== null),
  );

test('readiness names the first service that will never be up, and the first still on its way', () => {
  assert.deepEqual(verdict(healthy), { fatal: null, waiting: null });
  assert.equal(verdict(null).fatal?.why, 'was not created by docker compose');
  assert.equal(verdict({ Status: 'dead', ExitCode: 3 }).fatal?.why, 'stopped with exit code 3');
  assert.equal(
    verdict({ Status: 'running' }).fatal?.why,
    'has no health check in its compose definition, but sim.json says it has one',
  );
  assert.equal(verdict({ Status: 'created' }).waiting?.state, 'created');
  assert.equal(
    verdict({ Status: 'running', Health: { Status: 'starting' } }).waiting?.state,
    'starting',
  );
  assert.equal(
    verdict(healthy, { Status: 'exited', ExitCode: 1 }).fatal?.why,
    'exited with code 1',
  );
  assert.equal(verdict(healthy, { Status: 'running' }).waiting?.service, 'job');
});

test('status words a fault, the last run, the end of a run and a container', () => {
  assert.equal(
    faultText({ action: 'kill', service: 'app', since: 'now' }),
    'kill app (since now, scenario none)',
  );
  assert.equal(
    faultText({ action: 'down', api: 'pay', since: 'now', scenario: 's' }),
    'down the pay mock (since now, scenario s)',
  );
  assert.throws(() => faultText(null));
  assert.equal(lastRunText(null), 'no run is recorded');
  assert.equal(lastRunText({ sealed: true, at: 't' }), 'last run: sealed at t');
  assert.equal(lastRunText({ at: 't', reasons: ['a', 'b'] }), 'last run: not sealed at t: a; b');
  assert.match(
    lastRunText({ interrupted: 't' }),
    /^last run: interrupted at t, before it finished/,
  );
  const services = [
    { service: 'app', state: 'running', health: 'unhealthy' },
    { service: 'job', state: 'exited', health: null },
  ];
  assert.equal(
    wholeText({ services, faults: 2 }),
    'at the end of the last run: 2 services, NOT healthy: app (unhealthy); 2 faults still active',
  );
  assert.equal(
    wholeText({ services: [], faults: 0 }),
    'at the end of the last run: 0 services, all healthy; no active faults',
  );
  assert.throws(() => wholeText({ services: 'x' }));
  assert.equal(containerLine(box('app', healthy)), '  app              running (healthy)');
  assert.equal(
    containerLine(box('job', { Status: 'exited', ExitCode: 2 })),
    '  job              exited (exit 2)',
  );
});

test('only the record of this run is marked as interrupted', (t) => {
  const root = tempProject(t);
  markInterrupted(root, 'mine');
  assert.equal(existsSync(recordFile(root)), false);
  const journal = openJournal(root, 'p', 'mine');
  journal.note({ reasons: ['a'] });
  journal.note({ sealed: true });
  journal.save({ reasons: ['b'] });
  markInterrupted(root, 'other');
  const saved = () => parsed(readFileSync(recordFile(root), 'utf8'), isRecord);
  assert.equal(saved()['interrupted'], undefined);
  markInterrupted(root, 'mine');
  assert.ok(saved()['interrupted']);
  assert.deepEqual(saved()['reasons'], ['b']);
  assert.equal(journal.record().sealed, true);
  assert.deepEqual(Object.keys(saved()), [
    'run',
    'phase',
    'project',
    'at',
    'sealed',
    'network',
    'containers',
    'reasons',
    'probe',
    'interrupted',
  ]);
});

test('the note taken after a run holds how each service ended and the faults still on', (t) => {
  const root = tempProject(t);
  put(root, '.phaseproof/runs/sim-faults.json', '[{}]');
  assert.equal(activeFaults(root).length, 1);
  const m = machine(root, (args) =>
    args[0] === 'ps' ? ok('a\n') : ok(JSON.stringify([box('app', healthy)])),
  );
  const after = noteAfter(m, 'p');
  assert.deepEqual(field(after, 'services'), [
    { service: 'app', state: 'running', health: 'healthy' },
  ]);
  assert.equal(field(after, 'faults'), 1);
  const kept = parsed(readFileSync(recordFile(root), 'utf8'), isRecord);
  assert.equal(dig(kept, 'after', 'faults'), 1);
});

test('teardown removes the probe, then what carries the project label, and the files with the keys', (t) => {
  const root = tempProject(t);
  put(root, '.phaseproof/runs/sim-faults.json', '[]');
  put(root, `.phaseproof/cache/${composeFile(root).split(/[\\/]/).pop()}`, '{}');
  const found: Readonly<Record<string, string>> = { ps: 'c1\nc2\n', network: 'n1\n', volume: '' };
  const m = machine(root, (args) => (args.includes('-q') ? ok(found[args[0] ?? '']) : ok()));
  assert.deepEqual(teardown(m, 'p'), { containers: 2, networks: 1, volumes: 0 });
  const filter = '--filter label=com.docker.compose.project=p';
  assert.match(textValue(m.calls[0]), /^rm -f -v \S*p\S*$/);
  assert.deepEqual(m.calls.slice(1), [
    `ps -a -q ${filter}`,
    'rm -f -v c1 c2',
    `network ls -q ${filter}`,
    'network rm n1',
    `volume ls -q ${filter}`,
  ]);
  assert.equal(existsSync(faultFile(root)), false);
  assert.equal(existsSync(composeFile(root)), false);
});

test('sim down says what it removed, and refuses when something is left', (t) => {
  const root = tempProject(t);
  const said: string[] = [];
  simDown(
    machine(root, () => ok()),
    (line) => said.push(line),
  );
  assert.match(textValue(said[0]), /^sim down: removed 0 containers, 0 networks and 0 volumes of /);
  const stuck = machine(root, (args) => (args[0] === 'ps' ? ok('c1\n') : ok()));
  assert.throws(() => simDown(stuck, () => {}), /1 container of \S+ could not be removed/);
});
