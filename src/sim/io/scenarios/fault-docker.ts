// What a fault asks of docker: the containers it is aimed at and the mocks it talks to.
import { doorSpec, projectFilter, sealedNetwork } from '../../environment/compose';
import { tail } from '../../environment/docker-client';
import type { Manifest } from '../../environment/manifest-types';
import { reasonText } from '../../environment/seal';
import { at, fieldsOf, listOf } from '../../environment/seal-fields';
import { FaultError, reconnectReason } from '../../scenarios/fault-types';
import { inspect, judgeNow, lines } from '../environment/inspect';
import type { Machine } from '../environment/machine';

export type Simulated = {
  readonly machine: Machine;
  readonly manifest: Manifest;
  readonly project: string;
};

export const containerOf = ({ machine, project }: Simulated, service: string): string | null => {
  const filters = [projectFilter(project), `label=com.docker.compose.service=${service}`];
  const args = ['ps', '-a', '-q', ...filters.flatMap((filter) => ['--filter', filter])];
  const ids = lines(machine.docker.sync(args).stdout);
  return ids.length === 1 ? (ids[0] ?? null) : null;
};

export type Admin = {
  readonly api: string;
  readonly method: string;
  readonly path: string;
  readonly body?: object;
};

// Answers the HTTP status of the mock's admin API, or why curl could not ask.
export const askMock = (simulated: Simulated, { api, method, path, body }: Admin): string => {
  const mock = simulated.manifest.mocks?.[api];
  const id = mock && containerOf(simulated, mock.service);
  if (!mock || !id) throw new FaultError('mock', `the ${api} mock is not running`);
  const data = body ? ['-H', 'Content-Type: application/json', '-d', JSON.stringify(body)] : [];
  const result = simulated.machine.docker.sync([
    ...['exec', id, 'curl', '-s', '-o', '/dev/null', '-w', '%{http_code}', '-X', method],
    ...data,
    `http://localhost:${mock.port}/__admin/${path}`,
  ]);
  if (result.status === 0) return result.stdout.trim();
  return `curl exit ${result.status}: ${tail(result.stderr, 1)}`;
};

const networksOf = (simulated: Simulated, id: string): unknown =>
  at(inspect(simulated.machine, [id])[0], 'NetworkSettings', 'Networks');

// The names the container answers to on the sealed network, without the one docker gives it.
export const aliasesOf = (simulated: Simulated, id: string): readonly string[] => {
  const net = sealedNetwork(simulated.project);
  const mine = at(networksOf(simulated, id), net, 'Aliases') ?? [];
  const names = listOf(mine).map(String);
  return [...new Set(names.filter((alias) => alias !== id.slice(0, 12)))];
};

export type Reconnect = {
  readonly service: string;
  readonly id: string;
  readonly aliases: readonly string[];
};

// Answers why the container is not back as it was, or null.
export const reconnect = (simulated: Simulated, to: Reconnect): string | null => {
  const { machine, manifest, project } = simulated;
  const { service, id, aliases } = to;
  const net = sealedNetwork(project);
  const flags = aliases.flatMap((alias) => ['--alias', alias]);
  const result = machine.docker.sync(['network', 'connect', ...flags, net, id]);
  if (result.status !== 0) {
    const said = tail(result.stderr, 2);
    return `docker could not connect ${service} to the sealed network: ${said}`;
  }
  const networks = fieldsOf(networksOf(simulated, id));
  const reason = reconnectReason({ service, project, networks }, at(networks, net, 'Aliases'));
  if (reason) return reason;
  const seal = judgeNow(machine, project, doorSpec(manifest.door));
  if (seal.sealed) return null;
  const why = seal.reasons.map(reasonText).join('; ');
  return `the simulation is not sealed after ${service} was reconnected: ${why}`;
};
