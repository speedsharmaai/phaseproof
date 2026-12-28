// The project around the phase: the stack map, a block, what git ignores, and phases/.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { readOrDefault } from '../../kernel';
import { blockFile } from '../../phase';
import { hostsOther } from '../../phase/io';
import { staleStack } from '../../stack/io';
import { warn, type Finding, type Tracked } from '../finding';
import { git } from './git';

const MANY_UNTRACKED = 500;

const named = (files: readonly string[]): string =>
  `${files[0]}${files.length > 1 ? ` and ${files.length - 1} more` : ''}`;

export const stackCheck = ({ root }: Tracked): Finding[] => {
  const stale = staleStack(root);
  const again = hostsOther(root) ? 'phaseproof stack' : '/phaseproof:stack';
  const damaged = `.phaseproof/stack.json is damaged (it is not valid JSON, or its list of input files is not a list of project paths). Run ${again} to write it again`;
  const gone = `${named(stale.deleted)} was deleted since .phaseproof/stack.json was made, so the stack map may be out of date. Run ${again} to refresh it`;
  const older = `.phaseproof/stack.json is older than ${named(stale.changed)}, so the stack map may be out of date. Run ${again} to refresh it`;
  return [
    ...(stale.damaged ? [warn(damaged)] : []),
    ...(stale.deleted.length ? [warn(gone)] : []),
    ...(stale.changed.length ? [warn(older)] : []),
  ];
};

export const blockCheck = ({ root, phase }: Tracked): Finding[] =>
  existsSync(blockFile(root, phase))
    ? [warn(`phase ${phase} is blocked after two failed code reviews and waits on the owner`)]
    : [];

export const untrackedCheck = ({ root, inGit }: Tracked): Finding[] => {
  if (!inGit) return [];
  const probe = '.phaseproof/approvals/phase-00.json';
  const ignored = git(root, ['check-ignore', '-q', '--no-index', probe]).status === 0;
  const others = git(root, ['ls-files', '--others', '--exclude-standard', '-z', '--', '.']);
  const count = others.status === 0 ? others.stdout.split('\0').filter(Boolean).length : 0;
  const hidden = '.phaseproof/ is gitignored. Commit it: approvals and gates are the audit trail';
  const many = `${count} untracked files are not gitignored. Ignore build and test output; it slows the review record and shows up as gate warnings`;
  return [...(ignored ? [warn(hidden)] : []), ...(count > MANY_UNTRACKED ? [warn(many)] : [])];
};

export const phasesFolderCheck = ({ root }: Tracked): Finding[] => {
  const folder = join(root, 'phases');
  const hasPhases = readOrDefault(
    () => statSync(folder).isDirectory() && readdirSync(folder).length > 0,
    false,
  );
  return hasPhases ? [] : [warn('no phases/ folder yet. /phaseproof:kickoff writes it')];
};
