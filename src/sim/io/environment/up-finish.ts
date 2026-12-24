// Once healthy: finds the way in, proves there is no way out, and says so.
import { WARNING } from '../../environment/refusal';
import { probeProblems } from '../../environment/probe';
import { reasonText, serviceOf } from '../../environment/seal';
import { at, listOf } from '../../environment/seal-fields';
import { DOOR } from '../../environment/manifest-types';
import { containerIds, inspect, judgeNow } from './inspect';
import { runProbe } from './probe';
import { fail, type Up } from './up-context';

export type Running = {
  readonly count: number;
  // Service name to the port on 127.0.0.1 that reaches it.
  readonly door: Readonly<Record<string, unknown>>;
};

export const findDoor = (up: Up): Running & { readonly hostPort: unknown } => {
  const { machine, project, manifest, door } = up;
  const live = inspect(machine, containerIds(machine, project));
  const box = live.find((container) => serviceOf(container) === DOOR);
  const hostOf = (port: unknown): unknown => {
    const bindings = at(box, 'NetworkSettings', 'Ports', `${port}/tcp`);
    return at(listOf(bindings)[0], 'HostPort');
  };
  const hostPort = hostOf(door.ports[0]);
  if (!hostPort) fail(up, 'the door has no published port, so the host has no way in');
  const ways = Object.entries(manifest.door).map(([service, port]) => [service, hostOf(port)]);
  return { count: live.length, door: Object.fromEntries(ways), hostPort };
};

export const proveSeal = async (up: Up, hostPort: unknown): Promise<void> => {
  const { machine, project, door, journal } = up;
  const target = { project, hostPort, doorPort: door.ports[0] };
  const probe = await machine.stopper.settle(runProbe(machine.docker, target));
  journal.note({ probe: probe.results });
  const leaks = probeProblems(probe);
  if (leaks.length) fail(up, `not sealed: ${leaks.join('; ')}.`);
  const again = judgeNow(machine, project, door);
  const beforeStart = journal.record().created ?? 0;
  const afterHealthy = again.sealed ? again.containers.length : 0;
  journal.note({ inspections: { beforeStart, afterHealthy } });
  if (!again.sealed) {
    const listed = again.reasons.map((reason) => `  ${reasonText(reason)}`).join('\n');
    fail(
      up,
      'not sealed after the services were healthy (something changed while they started):\n' +
        listed,
    );
  }
  journal.note({ sealed: true, reasons: [] });
};

export const announce = (up: Up, running: Running, startedAt: number): void => {
  const { manifest, options, out } = up;
  const seconds = Math.round((Date.now() - startedAt) / 1000);
  const services = Object.keys(manifest.services).length;
  out(`sim up: ${running.count} containers running, ${services} services healthy in ${seconds} s`);
  out(
    options.online
      ? `network: ON. ${WARNING}`
      : 'network: sealed (every container inspected before it started; probe: https, dns, ' +
          'host, door all blocked)',
  );
  for (const service of Object.keys(manifest.door)) {
    out(`door: ${service} http://127.0.0.1:${running.door[service]}`);
  }
};
