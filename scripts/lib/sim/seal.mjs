import { dockerRun, tail } from './docker.mjs';
import { PROBE_IMAGE, probeName, sealedNetwork } from './compose.mjs';
import { DOOR } from './manifest.mjs';

const SOCKET = /docker(?:\.sock|_engine)/;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const ports = (bindings) => Object.keys(bindings ?? {}).map((p) => p.split('/')[0]);

export function judgeSeal({ containers, network, project, door }) {
  const sealed = sealedNetwork(project);
  const reasons = [];
  const rows = [];
  if (network?.Internal !== true) reasons.push({ container: null, service: null, reason: `the network ${sealed} is not marked internal, so it has a route out` });
  if (!containers.length) reasons.push({ container: null, service: null, reason: 'no container was created, so there is nothing to inspect' });

  for (const raw of containers) {
    const name = String(raw.Name ?? '').replace(/^\//, '');
    const service = raw.Config?.Labels?.['com.docker.compose.service'] ?? name;
    const nets = Object.keys(raw.NetworkSettings?.Networks ?? {}).sort();
    rows.push({ name, service, networks: nets });
    const why = (reason) => reasons.push({ container: name, service, reason });
    const host = raw.HostConfig ?? {};
    const mode = host.NetworkMode ?? '';
    if (mode === 'host') why('uses the host network (network mode "host")');
    if (mode.startsWith('container:')) why(`shares another container's network (network mode "${mode}")`);
    if (host.Privileged) why('runs privileged');
    if ([...(host.Binds ?? []), ...(raw.Mounts ?? []).flatMap((m) => [m.Source, m.Destination])].some((s) => SOCKET.test(String(s)))) why('mounts the Docker socket');
    if (host.PublishAllPorts) why('publishes every port it exposes');

    const others = nets.filter((n) => n !== sealed);
    if (service !== DOOR) {
      if (others.length) why(`is attached to ${others.join(', ')}, not to the sealed network alone`);
      if (!nets.includes(sealed)) why('is not on the sealed network');
      const open = ports(host.PortBindings);
      if (open.length) why(`publishes port ${open.join(', ')} to the host`);
      continue;
    }
    if (!nets.includes(sealed)) why('is not on the sealed network');
    if (others.length > 1) why(`is attached to ${others.length} networks besides the sealed one`);
    const listed = ports(host.PortBindings);
    const wanted = door.ports.map(String);
    if (listed.some((p) => !wanted.includes(p))) why(`publishes ${listed.filter((p) => !wanted.includes(p)).join(', ')}, which sim.json does not list`);
    for (const list of Object.values(host.PortBindings ?? {})) if ((list ?? []).some((b) => b.HostIp !== '127.0.0.1')) why('publishes a port on an address other than 127.0.0.1');
    const written = raw.Config?.Image === door.image && same(raw.Config?.Entrypoint, door.entrypoint) && !(raw.Config?.Cmd ?? []).length && (raw.Config?.Env ?? []).includes(`DOOR_CONF=${door.conf}`);
    if (!written) why('is the door, but not with the image and command phaseproof writes for it');
  }
  return { sealed: reasons.length === 0, reasons, containers: rows };
}

export const reasonText = (r) => (r.container ? `service ${r.service} (container ${r.container}) ${r.reason}` : r.reason);

const SCRIPT = `t() { n=$1; shift; "$@" >/dev/null 2>&1; r=$?; case $r in 0) echo "$n=open";; 126|127) echo "$n=broken";; *) echo "$n=blocked";; esac; }
t https curl -sS --max-time 5 https://example.com
t dns timeout 5 nslookup example.com
t host curl -sS --max-time 5 "http://host.docker.internal:$1/"
t door sh -c "curl -s --max-time 5 --proxy http://${DOOR}:$2 http://example.com/ | grep -q 'Example Domain' || curl -s -o /dev/null --max-time 5 --proxy http://${DOOR}:$2 https://example.com"
t control curl -s -o /dev/null --max-time 5 "http://${DOOR}:$2/"`;

const WHAT = { https: 'an HTTPS request to the internet', dns: 'a DNS lookup of an outside name', host: "a request to the host machine's own address", door: 'a request to the outside by way of the door' };

export async function runProbe(root, { project, hostPort, doorPort }) {
  const args = ['run', '--rm', '--name', probeName(project), '--network', sealedNetwork(project), '--add-host', 'host.docker.internal:host-gateway', '--entrypoint', 'sh', PROBE_IMAGE, '-c', SCRIPT, 'sh', String(hostPort), String(doorPort)];
  const r = await dockerRun(root, args, { timeout: 90000 });
  const results = {};
  for (const line of r.stdout.split('\n')) {
    const m = /^(https|dns|host|door|control)=(open|blocked|broken)$/.exec(line.trim());
    if (m) results[m[1]] = m[2];
  }
  return { results, error: r.status === 0 ? null : tail(r.stderr, 5) };
}

export function probeProblems({ results, error }) {
  const out = Object.entries(WHAT).filter(([k]) => results[k] === 'open').map(([k, what]) => `${what} got through`);
  const unknown = Object.keys(WHAT).filter((k) => results[k] !== 'blocked' && results[k] !== 'open');
  if (unknown.length || results.control !== 'open') out.push(`the probe could not run its checks (${unknown.length ? `no clear answer for ${unknown.join(', ')}` : 'it could not reach the door'}${error ? `: ${error}` : ''}), so it proves nothing`);
  return out;
}
