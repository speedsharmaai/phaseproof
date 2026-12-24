// One <dependency> of the project, as its tags fill it in.
import { problemAt, type Dependency } from './read';

export type PomDependency = {
  readonly line: number;
  readonly artifactLine?: number;
  readonly groupId?: string;
  readonly artifactId?: string;
  readonly scope?: string;
  readonly optional?: string;
};

export const POM_LEAVES: ReadonlySet<string> = new Set([
  'groupId',
  'artifactId',
  'scope',
  'optional',
]);

type Found = { readonly deps: Dependency[]; readonly problems: string[] };

const isRuntime = ({ scope, optional }: PomDependency): boolean =>
  (!scope || scope === 'compile' || scope === 'runtime') && optional !== 'true';

export const collect = ({ deps, problems }: Found, found: PomDependency): void => {
  const { groupId, artifactId, artifactLine, line } = found;
  if (!groupId || !artifactId) {
    problems.push(problemAt(line, 'a dependency without a group and an artifact'));
  } else if (isRuntime(found)) deps.push({ pkg: `${groupId}:${artifactId}`, line: artifactLine });
};
