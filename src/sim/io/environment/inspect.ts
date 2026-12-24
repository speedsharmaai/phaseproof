// Looks at the containers, network and volumes of a compose project, and judges the seal.
import { lstatSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { attempt, parseJson } from '../../../kernel';
import { projectFilter, sealedNetwork, type Door } from '../../environment/compose';
import { DockerError, tail, type DockerResult } from '../../environment/docker-client';
import { judgeSeal, type Seal } from '../../environment/seal';
import { at, listOf, type Fields } from '../../environment/seal-fields';
import type { Machine } from './machine';

// A docker call that did not finish (killed, daemon not answering) is an error and is tried once
// more: its empty output never means "nothing there".
export const must = ({ docker }: Machine, args: readonly string[]): DockerResult => {
  const first = docker.sync(args);
  if (first.status === 0) return first;
  const again = docker.sync(args);
  if (again.status === 0) return again;
  throw new DockerError(
    `docker ${args.slice(0, 2).join(' ')} did not finish (exit ${again.status}): ` +
      tail(again.stderr, 2),
  );
};

const listed = (text: string): readonly unknown[] => {
  const answer = parseJson(text || '[]');
  if (Array.isArray(answer)) return answer;
  throw new DockerError('docker did not answer with a list');
};

export const lines = (text: string): readonly string[] => text.split('\n').filter(Boolean);

export const containerIds = (machine: Machine, project: string): readonly string[] =>
  lines(must(machine, ['ps', '-a', '-q', '--filter', projectFilter(project)]).stdout);

export const inspect = (machine: Machine, ids: readonly string[]): readonly unknown[] =>
  ids.length ? listed(must(machine, ['inspect', ...ids]).stdout) : [];

const networkOf = (machine: Machine, project: string): unknown => {
  const args = ['network', 'inspect', sealedNetwork(project)];
  const result = machine.docker.sync(args);
  if (result.status === 0) return listed(result.stdout)[0];
  if (/no such network|network .* not found/i.test(result.stderr)) return null;
  return listed(must(machine, args).stdout)[0];
};

const hasLink = (base: string, parts: readonly string[]): boolean =>
  parts.some((_, index) => lstatSync(join(base, ...parts.slice(0, index + 1))).isSymbolicLink());

// A bind is allowed only from inside sim/, with no symbolic link on the way.
export const isCleanBind = (root: string, source: unknown): boolean => {
  const looked = attempt(() => {
    for (const base of [root, realpathSync(root)]) {
      const inside = relative(base, String(source));
      const parts = inside.split(sep);
      if (inside.startsWith('..') || isAbsolute(inside) || parts[0] !== 'sim') continue;
      return !hasLink(base, parts);
    }
    return false;
  });
  // A path that cannot be looked at is not clean.
  return looked.ok && typeof source === 'string' && looked.value;
};

const volumesOf = (machine: Machine, containers: readonly unknown[]): Fields => {
  const mounts = containers.flatMap((container) => listOf(at(container, 'Mounts')));
  const volumes = mounts.filter((mount) => at(mount, 'Type') === 'volume');
  const names = [...new Set(volumes.map((mount) => String(at(mount, 'Name'))))];
  if (!names.length) return {};
  const found = listed(must(machine, ['volume', 'inspect', ...names]).stdout);
  return Object.fromEntries(found.map((volume) => [String(at(volume, 'Name')), volume]));
};

// An image that cannot be read is judged as having no digest, so the door is refused.
const imageOf = (machine: Machine, id: string): unknown => {
  const read = attempt(() => listed(machine.docker.sync(['image', 'inspect', id]).stdout)[0]);
  return read.ok ? read.value : undefined;
};

const imagesOf = (machine: Machine, containers: readonly unknown[]): Fields => {
  const ids = containers.map((container) => at(container, 'Image')).filter(Boolean);
  const unique = [...new Set(ids.map(String))];
  return Object.fromEntries(unique.map((id) => [id, imageOf(machine, id)]));
};

export type Judged = Seal & { readonly raw: readonly unknown[] };

export const judgeNow = (machine: Machine, project: string, door: Door): Judged => {
  const containers = inspect(machine, containerIds(machine, project));
  const volumes = volumesOf(machine, containers);
  const images = imagesOf(machine, containers);
  const seal = judgeSeal({
    containers,
    network: networkOf(machine, project),
    project,
    door,
    images,
    volumes,
    isCleanBind: (source) => Boolean(machine.root) && isCleanBind(machine.root, source),
  });
  return { raw: containers, ...seal };
};
