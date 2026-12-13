import { lstatSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { dockerRun, tail } from './docker.mjs';
import { DOOR_DIGEST, PROBE_IMAGE, probeName, sealedNetwork } from './compose.mjs';
import { DOOR } from './manifest.mjs';


const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const none = (v) => v == null || (Array.isArray(v) ? v.length === 0 : typeof v === 'object' ? Object.keys(v).length === 0 : v === '' || v === false || v === 0);
const NAMESPACES = [['PidMode', ['']], ['IpcMode', ['', 'private', 'shareable']], ['UTSMode', ['']], ['UsernsMode', ['']], ['CgroupnsMode', ['', 'private']]];
const LABEL = 'com.docker.compose.project';
const SECOND = 1e9;

// Fields read one by one below (or through the container's Mounts, which show what Mounts and Binds really became).
const CHECKED = new Set(['Binds', 'Mounts', 'NetworkMode', 'PortBindings', 'PublishAllPorts', 'Privileged', 'CapAdd', 'CapDrop', 'SecurityOpt', 'Devices', 'DeviceRequests', 'PidMode', 'IpcMode', 'UTSMode', 'UsernsMode', 'CgroupnsMode', 'MaskedPaths', 'ReadonlyPaths']);
// Fields that give a container no more reach, each with the one word for why. Everything else Docker returns must be empty.
const NO_REACH = new Set([
  'ContainerIDFile', 'LogConfig', 'RestartPolicy', 'AutoRemove', 'VolumeDriver', 'ConsoleSize', 'Annotations', 'ShmSize', // bookkeeping
  'Runtime', 'Init', 'OomKillDisable', 'OomScoreAdj', 'Isolation', // how it runs
  'CpuShares', 'Memory', 'NanoCpus', 'CgroupParent', 'BlkioWeight', 'BlkioWeightDevice', 'BlkioDeviceReadBps', 'BlkioDeviceWriteBps', 'BlkioDeviceReadIOps', 'BlkioDeviceWriteIOps', // limits
  'CpuPeriod', 'CpuQuota', 'CpuRealtimePeriod', 'CpuRealtimeRuntime', 'CpusetCpus', 'CpusetMems', 'MemoryReservation', 'MemorySwap', 'MemorySwappiness', 'KernelMemory', 'KernelMemoryTCP', // limits
  'PidsLimit', 'Ulimits', 'CpuCount', 'CpuPercent', 'IOMaximumIOps', 'IOMaximumBandwidth', // limits
  'Sysctls', 'ExtraHosts', 'Dns', 'DnsOptions', 'DnsSearch', 'Links', // inside its own network namespace, which has no route out
  'ReadonlyRootfs', 'Tmpfs', 'GroupAdd', 'StorageOpt', // narrower or in-memory
]);
// Docker hides and freezes these by default. Emptying either list makes /proc/sys writable, a known way onto the host.
const MASKED = ['/proc/acpi', '/proc/kcore', '/proc/keys', '/proc/latency_stats', '/proc/sched_debug', '/proc/scsi', '/proc/timer_list', '/proc/timer_stats', '/sys/firmware'];
const READONLY = ['/proc/bus', '/proc/fs', '/proc/irq', '/proc/sys', '/proc/sysrq-trigger'];
const missing = (list, need) => need.filter((p) => !(Array.isArray(list) && list.includes(p)));

const ports = (bindings) => Object.keys(bindings ?? {}).map((p) => p.split('/')[0]);
// A bind is allowed only from inside sim/, with no symbolic link on the way, so no container can write .phaseproof/ or the code.
function cleanBind(root, source) {
  try {
    for (const base of [root, realpathSync(root)]) {
      const rel = relative(base, source);
      if (rel.startsWith('..') || isAbsolute(rel) || rel.split(sep)[0] !== 'sim') continue;
      let at = base;
      for (const part of rel.split(sep)) {
        at = join(at, part);
        if (lstatSync(at).isSymbolicLink()) return false;
      }
      return true;
    }
  } catch {
    // a path that cannot be looked at is not clean
  }
  return false;
}

// An allowlist: a container is sealed only when every field below is something phaseproof expects.
// Anything else, including a field this code does not know about being set, is not sealed.
export function judgeSeal({ containers, network, project, door, root, images = {}, volumes = {} }) {
  const sealed = sealedNetwork(project);
  const front = `${project}_front`;
  const reasons = [];
  const rows = [];
  const note = (reason) => reasons.push({ container: null, service: null, reason });
  if (!network) note(`the network ${sealed} does not exist`);
  else {
    if (network.Internal !== true) note(`the network ${sealed} is not marked internal (field Internal), so it has a route out`);
    if (network.Labels?.[LABEL] !== project) note(`the network ${sealed} was not created by this run: it does not carry the label of compose project ${project}`);
    const ids = new Set(containers.map((c) => c.Id));
    for (const [id, c] of Object.entries(network.Containers ?? {})) if (!ids.has(id)) note(`container ${c?.Name ?? id} is attached to ${sealed} but is not part of this simulation`);
  }
  if (!containers.length) note('no container was created, so there is nothing to inspect');

  for (const raw of containers) {
    const name = String(raw.Name ?? '').replace(/^\//, '');
    const service = raw.Config?.Labels?.['com.docker.compose.service'] ?? name;
    const nets = Object.keys(raw.NetworkSettings?.Networks ?? {}).sort();
    rows.push({ name, service, networks: nets });
    const why = (reason) => reasons.push({ container: name, service, reason });
    const host = raw.HostConfig ?? {};
    const isDoor = service === DOOR;
    for (const [key, value] of Object.entries(host)) if (!CHECKED.has(key) && !NO_REACH.has(key) && !none(value)) why(`sets HostConfig.${key}, which phaseproof does not allow (${JSON.stringify(value).slice(0, 80)})`);

    if (!none(host.Privileged)) why('runs privileged (field Privileged)');
    const unmasked = [...missing(host.MaskedPaths, MASKED), ...missing(host.ReadonlyPaths, READONLY)];
    if (unmasked.length) why(`leaves ${unmasked.join(', ')} open, which Docker hides or makes read-only by default (fields MaskedPaths and ReadonlyPaths)`);
    if (!none(host.PublishAllPorts)) why('publishes every port it exposes (field PublishAllPorts)');
    if (!none(host.CapAdd)) why(`adds capabilities ${host.CapAdd.join(', ')} (field CapAdd)`);
    if (!none(host.Devices) || !none(host.DeviceRequests)) why('is given host devices (field Devices or DeviceRequests)');
    if (!none(host.SecurityOpt) && !host.SecurityOpt.every((o) => /^no-new-privileges(:true)?$/.test(o))) why(`changes its security options to ${host.SecurityOpt.join(', ')} (field SecurityOpt)`);
    for (const [field, ok] of NAMESPACES) if (host[field] != null && !ok.includes(host[field])) why(`shares a namespace with the host or another container (field ${field} is "${host[field]}")`);
    const mode = host.NetworkMode ?? '';
    if (!(isDoor ? [sealed, front] : [sealed]).includes(mode)) why(`has network mode "${mode}", not ${isDoor ? 'the sealed or front network' : 'the sealed network'} (field NetworkMode)`);

    const binds = (host.Binds ?? []).length;
    let bound = 0;
    for (const m of raw.Mounts ?? []) {
      if (m.Type === 'tmpfs') continue;
      if (m.Type === 'bind') {
        bound++;
        if (isDoor || !root || !cleanBind(root, m.Source)) why(`bind-mounts ${m.Source}, which is not inside sim/ without a link on the way (field Mounts)`);
      } else if (m.Type === 'volume') {
        const v = volumes[m.Name];
        if (isDoor) why(`mounts the volume ${m.Name}, which the door never has (field Mounts)`);
        else if (!v) why(`mounts the volume ${m.Name}, which could not be inspected (field Mounts)`);
        else if (v.Driver !== 'local' || !none(v.Options)) why(`mounts the volume ${m.Name}, which is not a plain local volume (driver ${v.Driver}, options ${JSON.stringify(v.Options)}) (field Mounts)`);
        else if (v.Labels?.[LABEL] !== project && !/^[0-9a-f]{64}$/.test(m.Name)) why(`mounts the volume ${m.Name}, which is not this project's (field Mounts)`);
      } else why(`has a mount of type ${m.Type} (field Mounts)`);
    }
    if (binds > bound) why('has binds that are not in its mount list (field Binds)');

    if (!isDoor) {
      if (!same(nets, [sealed])) why(`is attached to ${nets.join(', ') || 'no network'}, not to the sealed network alone (field Networks)`);
      const open = ports(host.PortBindings);
      if (open.length) why(`publishes port ${open.join(', ')} to the host (field PortBindings)`);
      continue;
    }
    const wrong = (field, got) => why(`is the door, but ${field} is not what phaseproof wrote${got ? ` (${got})` : ''}`);
    const image = images[raw.Image];
    const imageConfig = image?.Config ?? {};
    if (raw.Config?.Image !== door.image) wrong('Image', raw.Config?.Image);
    if (!(image?.RepoDigests ?? []).some((d) => d.endsWith(`@${DOOR_DIGEST}`))) wrong('image content', 'the image behind it was not pulled from the pinned digest, so it may be built locally or be another image under the same name');
    if (!same(raw.Config?.Entrypoint, door.entrypoint)) wrong('Entrypoint');
    if (!none(raw.Config?.Cmd)) wrong('Cmd');
    if (!same([...(raw.Config?.Env ?? [])].sort(), [...(imageConfig.Env ?? []), `DOOR_CONF=${door.conf}`].sort())) wrong('Env');
    const h = raw.Config?.Healthcheck;
    const ours = door.health;
    if (!none(h) && !(same(h.Test, ours.test) && h.Interval === 3 * SECOND && h.Timeout === 3 * SECOND && h.Retries === ours.retries && none(h.StartPeriod))) wrong('Healthcheck', JSON.stringify(h.Test));
    if ((raw.Config?.User ?? '') !== (imageConfig.User ?? '')) wrong('User');
    if ((raw.Config?.WorkingDir ?? '') !== (imageConfig.WorkingDir ?? '')) wrong('WorkingDir');
    if (!none(host.CapDrop)) wrong('CapDrop');
    if (!same(nets, [front, sealed].sort())) why(`is attached to ${nets.join(', ')}, not to the sealed and front networks alone (field Networks)`);
    const listed = ports(host.PortBindings).sort();
    if (!same(listed, door.ports.map(String).sort())) why(`publishes ${listed.join(', ') || 'nothing'}, but sim.json lists ${door.ports.join(', ')} (field PortBindings)`);
    for (const list of Object.values(host.PortBindings ?? {})) if (list?.length !== 1 || list[0].HostIp !== '127.0.0.1' || !['', '0'].includes(list[0].HostPort)) why('publishes a port on an address or host port other than a free one on 127.0.0.1 (field PortBindings)');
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
