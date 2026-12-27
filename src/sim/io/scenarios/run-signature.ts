// What the owner signed is what runs: the docker program, its endpoint and daemon, and every file
// under sim/.
import { changedSim } from '../../../phase/io';
import { refuse } from '../../environment/refusal';
import { propertyOf } from '../../scenarios/property';
import type { Docker } from '../environment/docker';
import { dockerIdentity, type DockerIdentity } from '../environment/identity';
import type { RunEnv } from './run-env';

const otherDocker = (signed: unknown, now: DockerIdentity): string =>
  `this phase was approved against another Docker (${String(propertyOf(signed, 'endpoint'))}, ` +
  `daemon ${String(propertyOf(signed, 'daemonId')).slice(0, 12)}); this one is ` +
  `${now.endpoint ?? 'not answering'}, daemon ` +
  `${String(now.daemonId ?? 'unknown').slice(0, 12)}. The owner approves again`;

const unanswered = (): DockerIdentity => ({
  path: null,
  endpoint: process.env['DOCKER_HOST'] || null,
  daemonId: null,
});

// Answers the docker client on the signed program.
export const signedDocker = (env: RunEnv, phase: string, approval: unknown): Docker => {
  const signed = propertyOf(propertyOf(approval, 'proof'), 'docker');
  const path = propertyOf(signed, 'path');
  if (!path) {
    return refuse(
      'this phase requires proof, but its approval recorded no docker program (Docker was not ' +
        'found when the owner approved). The owner approves again with Docker running',
    );
  }
  // A list or a number would be run as the text it turns into.
  if (typeof path !== 'string') return refuse(otherDocker(signed, unanswered()));
  const docker = env.docker(path);
  const now = dockerIdentity(docker);
  const isSame =
    now.endpoint === propertyOf(signed, 'endpoint') &&
    now.daemonId === propertyOf(signed, 'daemonId');
  if (!isSame) refuse(otherDocker(signed, now));
  const moved = changedSim(env.root, phase);
  if (moved.length) {
    refuse(
      `sim/ differs from what the owner signed: ${moved.slice(0, 5).join(', ')}. The owner ` +
        'approves again',
    );
  }
  return docker;
};
