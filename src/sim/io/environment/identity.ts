// The docker program, the endpoint it resolves to and the daemon's own id. An agent that replaces
// the program or the daemon is not caught.
import { attempt } from '../../../kernel';
import { DockerError } from '../../environment/docker-client';
import type { Docker } from './docker';

const ASK_TIMEOUT_MS = 20_000;

export type DockerIdentity = {
  readonly path: string | null;
  readonly endpoint: string | null;
  readonly daemonId: string | null;
};

const ask = (docker: Docker, args: readonly string[]): string | null => {
  const asked = attempt(() => docker.sync(args, ASK_TIMEOUT_MS));
  if (!asked.ok || asked.value.status !== 0) return null;
  return asked.value.stdout.trim() || null;
};

const programOf = (docker: Docker): string | null => {
  try {
    return docker.program();
  } catch (error) {
    if (!(error instanceof DockerError)) throw error;
    return null;
  }
};

export const dockerIdentity = (docker: Docker): DockerIdentity => {
  const path = programOf(docker);
  if (!path) return { path: null, endpoint: null, daemonId: null };
  return {
    path,
    endpoint:
      process.env['DOCKER_HOST'] ||
      ask(docker, ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']),
    daemonId: ask(docker, ['info', '--format', '{{.ID}}']),
  };
};
