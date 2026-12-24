// What a container has mounted. A bind only from inside sim/, so no container can write
// .phaseproof/ or the code; a volume only a plain local one of this project.
import { at, isNone, itemsOf, lengthOf, type Fields } from './seal-fields';

export const PROJECT_LABEL = 'com.docker.compose.project';

export type Mounting = {
  readonly project: string;
  readonly volumes: Fields;
  readonly isDoor: boolean;
  // True when the path is inside sim/ with no link on the way.
  readonly isCleanBind: (source: unknown) => boolean;
};

const volumeReason = (name: unknown, mounting: Mounting): string | null => {
  const volume = mounting.volumes[String(name)];
  if (mounting.isDoor) return `mounts the volume ${name}, which the door never has (field Mounts)`;
  if (!volume) return `mounts the volume ${name}, which could not be inspected (field Mounts)`;
  const driver = at(volume, 'Driver');
  const options = at(volume, 'Options');
  if (driver !== 'local' || !isNone(options)) {
    return (
      `mounts the volume ${name}, which is not a plain local volume (driver ${driver}, ` +
      `options ${JSON.stringify(options)}) (field Mounts)`
    );
  }
  const isOwn = at(volume, 'Labels', PROJECT_LABEL) === mounting.project;
  if (isOwn || /^[0-9a-f]{64}$/.test(String(name))) return null;
  return `mounts the volume ${name}, which is not this project's (field Mounts)`;
};

const mountReason = (mount: unknown, mounting: Mounting): string | null => {
  const type = at(mount, 'Type');
  if (type === 'tmpfs') return null;
  if (type === 'volume') return volumeReason(at(mount, 'Name'), mounting);
  if (type !== 'bind') return `has a mount of type ${type} (field Mounts)`;
  const source = at(mount, 'Source');
  if (!mounting.isDoor && mounting.isCleanBind(source)) return null;
  return `bind-mounts ${source}, which is not inside sim/ without a link on the way (field Mounts)`;
};

export const mountReasons = (
  container: unknown,
  binds: unknown,
  mounting: Mounting,
): readonly string[] => {
  const mounts = itemsOf(at(container, 'Mounts'));
  const reasons = mounts.flatMap((mount) => mountReason(mount, mounting) ?? []);
  const bound = mounts.filter((mount) => at(mount, 'Type') === 'bind').length;
  if (!(lengthOf(binds) > bound)) return reasons;
  return [...reasons, 'has binds that are not in its mount list (field Binds)'];
};
