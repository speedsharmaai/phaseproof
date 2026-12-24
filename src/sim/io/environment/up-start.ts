// Starts the containers and waits until each service is healthy, or gives up with its last lines.
import { renderedArgs } from '../../environment/compose';
import { tail, type DockerResult } from '../../environment/docker-client';
import { readiness, type Unready, type Readiness } from '../../environment/readiness';
import { containerIds, inspect } from './inspect';
import { fail, type Up } from './up-context';

const POLL_MS = 1000;

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

type Waited = {
  // Holds the answer of `compose start` once it has one.
  readonly answers: readonly DockerResult[];
  readonly deadline: number;
};

const startContainers = (up: Up, file: string): Waited => {
  const { machine, project, abort, seconds } = up;
  const args = renderedArgs({ root: machine.root, project }, file, ['start']);
  const answers: DockerResult[] = [];
  const options = { timeoutMs: seconds * 1000, signal: abort.signal };
  void machine.docker.run(args, options).then((result) => answers.push(result));
  return { answers, deadline: Date.now() + seconds * 1000 };
};

// `compose start` answered with a failure.
const startProblem = ({ answers }: Waited, waiting: Readiness['waiting']): Unready | null => {
  const [started] = answers;
  if (!started?.status) return null;
  const why = `could not be started: ${tail(started.stderr, 5)}`;
  return { service: waiting?.service ?? 'the simulation', why, id: waiting?.id };
};

const problemIn = (up: Up, waited: Waited, { fatal, waiting }: Readiness): Unready | null => {
  const found = fatal ?? startProblem(waited, waiting);
  if (found) return found;
  if (!waiting || Date.now() <= waited.deadline) return null;
  const why = `was still ${waiting.state} after ${up.seconds} seconds`;
  return { service: waiting.service, why, id: waiting.id };
};

const giveUp = (up: Up, { service, why, id }: Unready): never => {
  const logs = id
    ? up.machine.docker.sync(['logs', '--tail', '20', String(id)])
    : { stdout: '', stderr: '' };
  const last = tail(`${logs.stdout}\n${logs.stderr}`, 20);
  return fail(up, `service ${service} ${why}.\nlast 20 log lines of ${service}:\n${last}`);
};

export const startAndWait = async (up: Up, file: string): Promise<void> => {
  const { machine, project, manifest } = up;
  const waited = startContainers(up, file);
  const printed: string[] = [];
  for (;;) {
    const state = readiness(manifest, inspect(machine, containerIds(machine, project)));
    const problem = problemIn(up, waited, state);
    if (problem) giveUp(up, problem);
    if (!state.waiting) return;
    const line = `waiting on ${state.waiting.service} (${state.waiting.state})`;
    if (line !== printed.at(-1)) {
      printed.push(line);
      up.out(line);
    }
    await machine.stopper.settle(sleep(POLL_MS));
  }
};
