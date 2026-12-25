import { probeName, PROBE_IMAGE, sealedNetwork } from '../../environment/compose';
import { tail } from '../../environment/docker-client';
import { PROBE_SCRIPT, readProbe, type Probe } from '../../environment/probe';
import type { Docker } from './docker';

const TIMEOUT_MS = 90_000;

export type Target = {
  readonly project: string;
  readonly hostPort: unknown;
  readonly doorPort: unknown;
};

export const runProbe = async (docker: Docker, target: Target): Promise<Probe> => {
  const { project, hostPort, doorPort } = target;
  const args = [
    ...['run', '--rm', '--name', probeName(project), '--network', sealedNetwork(project)],
    ...['--add-host', 'host.docker.internal:host-gateway', '--entrypoint', 'sh'],
    ...[PROBE_IMAGE, '-c', PROBE_SCRIPT, 'sh', String(hostPort), String(doorPort)],
  ];
  const result = await docker.run(args, { timeoutMs: TIMEOUT_MS });
  const error = result.status === 0 ? null : tail(result.stderr, 5);
  return { results: readProbe(result.stdout), error };
};
