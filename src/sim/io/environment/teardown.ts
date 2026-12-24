// Removes what a simulation made, by its compose project label and nothing else.
import { rmSync } from 'node:fs';
import { probeName, projectFilter } from '../../environment/compose';
import { DockerError } from '../../environment/docker-client';
import { refuse } from '../../environment/refusal';
import { containerIds, lines, must } from './inspect';
import type { Machine } from './machine';
import { projectName } from './project';
import { composeFile, faultFile } from './records';

export type Removed = {
  readonly containers: number;
  readonly networks: number;
  readonly volumes: number;
};

type Kind = { readonly list: readonly string[]; readonly remove: readonly string[] };

const removeAll = (machine: Machine, project: string, { list, remove }: Kind): number => {
  const asked = [...list, '-q', '--filter', projectFilter(project)];
  const found = lines(must(machine, asked).stdout);
  if (found.length) machine.docker.sync([...remove, ...found]);
  return found.length;
};

export const teardown = (machine: Machine, project: string): Removed => {
  machine.docker.sync(['rm', '-f', '-v', probeName(project)]);
  rmSync(faultFile(machine.root), { force: true });
  rmSync(composeFile(machine.root), { force: true });
  const each = (kind: Kind): number => removeAll(machine, project, kind);
  const containers = each({ list: ['ps', '-a'], remove: ['rm', '-f', '-v'] });
  const networks = each({ list: ['network', 'ls'], remove: ['network', 'rm'] });
  const volumes = each({ list: ['volume', 'ls'], remove: ['volume', 'rm'] });
  return { containers, networks, volumes };
};

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

export const simDown = (machine: Machine, out: (line: string) => void): void => {
  const project = projectName(machine.root);
  try {
    const removed = teardown(machine, project);
    const left = containerIds(machine, project).length;
    if (left) {
      refuse(
        `${plural(left, 'container')} of ${project} could not be removed. Look at docker ps -a ` +
          `--filter ${projectFilter(project)}`,
      );
    }
    out(
      `sim down: removed ${plural(removed.containers, 'container')}, ` +
        `${plural(removed.networks, 'network')} and ${plural(removed.volumes, 'volume')} ` +
        `of ${project}`,
    );
  } catch (error) {
    if (error instanceof DockerError) refuse(error.message);
    throw error;
  }
};
