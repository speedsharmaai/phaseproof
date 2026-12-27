// A mock's Java process answers its health check before the rest of it is warm, so each is asked
// for another path until it is quick.
import type { Manifest, MockEntry } from '../../environment/manifest-types';
import type { Machine } from '../environment/machine';

export const WARM_MS = 200;
export const WARM_TRIES = 20;

const ASK_TIMEOUT_MS = 10_000;

export type Warming = {
  readonly machine: Machine;
  readonly manifest: Manifest;
  // The arguments that run docker compose on the simulation.
  readonly compose: readonly string[];
};

// The time is curl's own: the docker command around it takes longer than the limit by itself.
const askArgs = (compose: readonly string[], mock: MockEntry): readonly string[] => [
  ...compose,
  'exec',
  '-T',
  mock.service,
  'curl',
  '-s',
  '-o',
  '/dev/null',
  '-w',
  '%{time_total}',
  '--max-time',
  '5',
  `http://localhost:${mock.port}/`,
];

const isQuick = async (
  machine: Machine,
  ask: readonly string[],
  tries: number,
): Promise<boolean> => {
  await machine.stopper.checkpoint();
  const asked = machine.docker.sync(ask, ASK_TIMEOUT_MS);
  const seconds = Number(asked.stdout);
  // A refused connection fails in no time, and no output reads as 0: neither is an answer.
  if (asked.status === 0 && seconds > 0 && seconds * 1000 < WARM_MS) return true;
  return tries > 1 && isQuick(machine, ask, tries - 1);
};

export const warmMocks = async (
  { machine, manifest, compose }: Warming,
  out: (line: string) => void,
): Promise<void> => {
  for (const [api, mock] of Object.entries(manifest.mocks ?? {})) {
    if (await isQuick(machine, askArgs(compose, mock), WARM_TRIES)) continue;
    out(
      `mock ${api}: still slow after ${WARM_TRIES} warm-up requests. The run goes on, and the ` +
        'first scenario may fail because of it',
    );
  }
};
