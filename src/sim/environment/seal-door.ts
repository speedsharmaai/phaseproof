// The door is the one container with a way out, so every part of it must be what phaseproof wrote.
import { DOOR_DIGEST, type Door } from './compose';
import {
  at,
  entriesOf,
  fieldsOf,
  isNone,
  isSame,
  itemsOf,
  portsOf,
  type Fields,
} from './seal-fields';

const SECOND_NS = 1e9;

export type DoorBox = {
  readonly container: unknown;
  readonly door: Door;
  // What docker says about the image the container was made from.
  readonly image: unknown;
  readonly networks: readonly string[];
  // The sealed and front networks, sorted.
  readonly wantedNetworks: readonly string[];
};

const wrong = (field: string, got: unknown): string =>
  `is the door, but ${field} is not what phaseproof wrote${got ? ` (${got})` : ''}`;

const isPinned = (digest: unknown): boolean => {
  if (typeof digest === 'string') return digest.endsWith(`@${DOOR_DIGEST}`);
  throw new TypeError('docker inspect names an image digest that is not text');
};

const isFromPinned = (image: unknown): boolean => {
  const digests = at(image, 'RepoDigests');
  return Array.isArray(digests) && digests.some(isPinned);
};

const imageReasons = ({ container, door, image }: DoorBox): readonly string[] => {
  const named = at(container, 'Config', 'Image');
  const content =
    'the image behind it was not pulled from the pinned digest, so it may be built locally or ' +
    'be another image under the same name';
  return [
    ...(named === door.image ? [] : [wrong('Image', named)]),
    ...(isFromPinned(image) ? [] : [wrong('image content', content)]),
  ];
};

const isOurHealth = (health: unknown, { health: ours }: Door): boolean =>
  isSame(at(health, 'Test'), ours.test) &&
  at(health, 'Interval') === 3 * SECOND_NS &&
  at(health, 'Timeout') === 3 * SECOND_NS &&
  at(health, 'Retries') === ours.retries &&
  isNone(at(health, 'StartPeriod'));

const environmentOf = (container: unknown, door: Door, image: unknown): boolean => {
  const given = [...itemsOf(at(container, 'Config', 'Env'))].sort();
  const expected = [...itemsOf(at(image, 'Config', 'Env')), `DOOR_CONF=${door.conf}`].sort();
  return isSame(given, expected);
};

const startReasons = ({ container, door, image }: DoorBox): readonly string[] => {
  const config = fieldsOf(at(container, 'Config'));
  const health = config['Healthcheck'];
  return [
    ...(isSame(config['Entrypoint'], door.entrypoint) ? [] : [wrong('Entrypoint', null)]),
    ...(isNone(config['Cmd']) ? [] : [wrong('Cmd', null)]),
    ...(environmentOf(container, door, image) ? [] : [wrong('Env', null)]),
    ...(isNone(health) || isOurHealth(health, door)
      ? []
      : [wrong('Healthcheck', JSON.stringify(at(health, 'Test')))]),
  ];
};

const identityReasons = ({ container, image }: DoorBox): readonly string[] =>
  ['User', 'WorkingDir']
    .filter(
      (field) => (at(container, 'Config', field) ?? '') !== (at(image, 'Config', field) ?? ''),
    )
    .map((field) => wrong(field, null));

const isLoopbackFree = (bindings: unknown): boolean => {
  if (!Array.isArray(bindings)) return false;
  const first: unknown = bindings[0];
  return (
    bindings.length === 1 &&
    at(first, 'HostIp') === '127.0.0.1' &&
    ['', '0'].some((free) => free === at(first, 'HostPort'))
  );
};

const portReasons = ({ door }: DoorBox, host: Fields): readonly string[] => {
  const listed = [...portsOf(host['PortBindings'])].sort();
  const wanted = door.ports.map(String).sort();
  const published = isSame(listed, wanted)
    ? []
    : [
        `publishes ${listed.join(', ') || 'nothing'}, but sim.json lists ` +
          `${door.ports.join(', ')} (field PortBindings)`,
      ];
  const open = entriesOf(host['PortBindings'])
    .filter(([, list]) => !isLoopbackFree(list))
    .map(
      () =>
        'publishes a port on an address or host port other than a free one on 127.0.0.1 ' +
        '(field PortBindings)',
    );
  return [...published, ...open];
};

export const doorReasons = (box: DoorBox, host: Fields): readonly string[] => [
  ...imageReasons(box),
  ...startReasons(box),
  ...identityReasons(box),
  ...(isNone(host['CapDrop']) ? [] : [wrong('CapDrop', null)]),
  ...(isSame(box.networks, box.wantedNetworks)
    ? []
    : [
        `is attached to ${box.networks.join(', ')}, not to the sealed and front networks alone ` +
          '(field Networks)',
      ]),
  ...portReasons(box, host),
];
