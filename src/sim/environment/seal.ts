// An allowlist: a container is sealed only when every field below is something phaseproof expects.
import { sealedNetwork, type Door } from './compose';
import { DOOR } from './manifest-types';
import { doorReasons } from './seal-door';
import { at, entriesOf, isSame, portsOf, type Fields } from './seal-fields';
import { hostReasons } from './seal-host';
import { mountReasons, PROJECT_LABEL } from './seal-mounts';

export type SealReason = {
  readonly container: string | null;
  readonly service: string | null;
  readonly reason: string;
};

export type SealRow = {
  readonly name: string;
  readonly service: string;
  readonly networks: readonly string[];
};

export type Seal = {
  readonly sealed: boolean;
  readonly reasons: readonly SealReason[];
  readonly containers: readonly SealRow[];
};

// Everything that was inspected, as docker printed it.
export type Inspected = {
  readonly containers: readonly unknown[];
  readonly network: unknown;
  readonly project: string;
  readonly door: Door;
  readonly images: Fields;
  readonly volumes: Fields;
  readonly isCleanBind: (source: unknown) => boolean;
};

export const reasonText = ({ container, service, reason }: SealReason): string =>
  container ? `service ${service} (container ${container}) ${reason}` : reason;

export const serviceOf = (container: unknown): string =>
  String(at(container, 'Config', 'Labels', 'com.docker.compose.service') ?? '');

const attached = ({ containers, network }: Inspected): readonly string[] => {
  const ids = new Set(containers.map((container) => at(container, 'Id')));
  return entriesOf(at(network, 'Containers'))
    .filter(([id]) => !ids.has(id))
    .map(([id, found]) => String(at(found, 'Name') ?? id));
};

const networkReasons = (inspected: Inspected): readonly string[] => {
  const { network, project } = inspected;
  const sealed = sealedNetwork(project);
  if (!network) return [`the network ${sealed} does not exist`];
  return [
    ...(at(network, 'Internal') === true
      ? []
      : [`the network ${sealed} is not marked internal (field Internal), so it has a route out`]),
    ...(at(network, 'Labels', PROJECT_LABEL) === project
      ? []
      : [
          `the network ${sealed} was not created by this run: it does not carry the label of ` +
            `compose project ${project}`,
        ]),
    ...attached(inspected).map(
      (name) => `container ${name} is attached to ${sealed} but is not part of this simulation`,
    ),
  ];
};

const modeReasons = (host: Fields, project: string, isDoor: boolean): readonly string[] => {
  const sealed = sealedNetwork(project);
  const mode = host['NetworkMode'] ?? '';
  const allowed = isDoor ? [sealed, `${project}_front`] : [sealed];
  if (allowed.some((name) => name === mode)) return [];
  const wanted = isDoor ? 'the sealed or front network' : 'the sealed network';
  return [`has network mode "${mode}", not ${wanted} (field NetworkMode)`];
};

const serviceNetworkReasons = (
  networks: readonly string[],
  host: Fields,
  project: string,
): readonly string[] => {
  const open = portsOf(host['PortBindings']);
  return [
    ...(isSame(networks, [sealedNetwork(project)])
      ? []
      : [
          `is attached to ${networks.join(', ') || 'no network'}, not to the sealed network ` +
            'alone (field Networks)',
        ]),
    ...(open.length ? [`publishes port ${open.join(', ')} to the host (field PortBindings)`] : []),
  ];
};

type Judged = { readonly row: SealRow; readonly reasons: readonly SealReason[] };

const judgeContainer = (container: unknown, inspected: Inspected): Judged => {
  const { project, door } = inspected;
  const name = String(at(container, 'Name') ?? '').replace(/^\//, '');
  const labelled = at(container, 'Config', 'Labels', 'com.docker.compose.service');
  const service = String(labelled ?? name);
  const settings = entriesOf(at(container, 'NetworkSettings', 'Networks'));
  const networks = settings.map(([network]) => network).sort();
  const host: Fields = Object.fromEntries(entriesOf(at(container, 'HostConfig')));
  // Only the name itself is the door: a label of another kind that reads as "door" is not.
  const isDoor = (labelled ?? name) === DOOR;
  const mounting = { ...inspected, isDoor };
  const image = inspected.images[String(at(container, 'Image'))];
  const wantedNetworks = [`${project}_front`, sealedNetwork(project)].sort();
  const reasons = [
    ...hostReasons(host),
    ...modeReasons(host, project, isDoor),
    ...mountReasons(container, host['Binds'], mounting),
    ...(isDoor
      ? doorReasons({ container, door, image, networks, wantedNetworks }, host)
      : serviceNetworkReasons(networks, host, project)),
  ];
  return {
    row: { name, service, networks },
    reasons: reasons.map((reason) => ({ container: name, service, reason })),
  };
};

export const judgeSeal = (inspected: Inspected): Seal => {
  const judged = inspected.containers.map((container) => judgeContainer(container, inspected));
  const nothing = inspected.containers.length
    ? []
    : ['no container was created, so there is nothing to inspect'];
  const reasons = [
    ...[...networkReasons(inspected), ...nothing].map((reason) => ({
      container: null,
      service: null,
      reason,
    })),
    ...judged.flatMap((each) => each.reasons),
  ];
  return { sealed: reasons.length === 0, reasons, containers: judged.map((each) => each.row) };
};
