// The HostConfig of a container: an allowlist. Anything this code does not know about being set
// is not sealed.
import { at, isNone, namesOf, type Fields } from './seal-fields';

const NAMESPACES = [
  ['PidMode', ['']],
  ['IpcMode', ['', 'private', 'shareable']],
  ['UTSMode', ['']],
  ['UsernsMode', ['']],
  ['CgroupnsMode', ['', 'private']],
] as const;

// Fields read one by one below (or through the container's Mounts, which show what Mounts and
// Binds really became).
const CHECKED: ReadonlySet<string> = new Set([
  ...['Binds', 'Mounts', 'NetworkMode', 'PortBindings', 'PublishAllPorts', 'Privileged'],
  ...['CapAdd', 'CapDrop', 'SecurityOpt', 'Devices', 'DeviceRequests', 'PidMode', 'IpcMode'],
  ...['UTSMode', 'UsernsMode', 'CgroupnsMode', 'MaskedPaths', 'ReadonlyPaths'],
]);

// Fields that give a container no more reach. Everything else Docker returns must be empty.
const NO_REACH: ReadonlySet<string> = new Set([
  // bookkeeping
  ...['ContainerIDFile', 'LogConfig', 'RestartPolicy', 'AutoRemove', 'VolumeDriver'],
  ...['ConsoleSize', 'Annotations', 'ShmSize'],
  // how it runs
  ...['Runtime', 'Init', 'OomKillDisable', 'OomScoreAdj', 'Isolation'],
  // limits
  ...['CpuShares', 'Memory', 'NanoCpus', 'CgroupParent', 'BlkioWeight', 'BlkioWeightDevice'],
  ...['BlkioDeviceReadBps', 'BlkioDeviceWriteBps', 'BlkioDeviceReadIOps'],
  ...['BlkioDeviceWriteIOps', 'CpuPeriod', 'CpuQuota', 'CpuRealtimePeriod'],
  ...['CpuRealtimeRuntime', 'CpusetCpus', 'CpusetMems', 'MemoryReservation', 'MemorySwap'],
  ...['MemorySwappiness', 'KernelMemory', 'KernelMemoryTCP', 'PidsLimit', 'Ulimits', 'CpuCount'],
  ...['CpuPercent', 'IOMaximumIOps', 'IOMaximumBandwidth'],
  // inside its own network namespace, which has no route out
  ...['Sysctls', 'ExtraHosts', 'Dns', 'DnsOptions', 'DnsSearch', 'Links'],
  // narrower or in-memory
  ...['ReadonlyRootfs', 'Tmpfs', 'GroupAdd', 'StorageOpt'],
]);

// Docker hides and freezes these by default. Emptying either list makes /proc/sys writable, a
// known way onto the host.
const MASKED = [
  ...['/proc/acpi', '/proc/kcore', '/proc/keys', '/proc/latency_stats', '/proc/sched_debug'],
  ...['/proc/scsi', '/proc/timer_list', '/proc/timer_stats', '/sys/firmware'],
];
const READONLY = ['/proc/bus', '/proc/fs', '/proc/irq', '/proc/sys', '/proc/sysrq-trigger'];

const missing = (list: unknown, wanted: readonly string[]): readonly string[] =>
  wanted.filter((path) => !(Array.isArray(list) && list.includes(path)));

const unknownFields = (host: Fields): readonly string[] =>
  Object.entries(host)
    .filter(([key, value]) => !CHECKED.has(key) && !NO_REACH.has(key) && !isNone(value))
    .map(([key, value]) => {
      const shown = String(JSON.stringify(value)).slice(0, 80);
      return `sets HostConfig.${key}, which phaseproof does not allow (${shown})`;
    });

const reachReasons = (host: Fields): readonly string[] => {
  const unmasked = [
    ...missing(host['MaskedPaths'], MASKED),
    ...missing(host['ReadonlyPaths'], READONLY),
  ];
  return [
    ...(isNone(host['Privileged']) ? [] : ['runs privileged (field Privileged)']),
    ...(unmasked.length
      ? [
          `leaves ${unmasked.join(', ')} open, which Docker hides or makes read-only by ` +
            'default (fields MaskedPaths and ReadonlyPaths)',
        ]
      : []),
    ...(isNone(host['PublishAllPorts'])
      ? []
      : ['publishes every port it exposes (field PublishAllPorts)']),
    ...(isNone(host['CapAdd'])
      ? []
      : [`adds capabilities ${namesOf(host['CapAdd'])} (field CapAdd)`]),
    ...(isNone(host['Devices']) && isNone(host['DeviceRequests'])
      ? []
      : ['is given host devices (field Devices or DeviceRequests)']),
  ];
};

const isNoNewPrivileges = (option: unknown): boolean =>
  /^no-new-privileges(:true)?$/.test(String(option));

const securityReasons = (host: Fields): readonly string[] => {
  const options = host['SecurityOpt'];
  if (isNone(options) || (Array.isArray(options) && options.every(isNoNewPrivileges))) return [];
  return [`changes its security options to ${namesOf(options)} (field SecurityOpt)`];
};

const namespaceReasons = (host: Fields): readonly string[] =>
  NAMESPACES.flatMap(([field, allowed]) => {
    const value = at(host, field);
    const isAllowed = allowed.some((mode) => mode === value);
    if (value === null || value === undefined || isAllowed) return [];
    return [`shares a namespace with the host or another container (field ${field} is "${value}")`];
  });

export const hostReasons = (host: Fields): readonly string[] => [
  ...unknownFields(host),
  ...reachReasons(host),
  ...securityReasons(host),
  ...namespaceReasons(host),
];
