// The phase: what the gate will run, its folder and scope, and whether the approval still holds.
import { existsSync } from 'node:fs';
import { field } from '../../kernel';
import { readJson } from '../../kernel/io';
import { approvalFile, SCOPE_LINES, scopeField, scopeList } from '../../phase';
import {
  configChanged,
  configWhat,
  gateRuns,
  loadConfig,
  longDocument,
  phaseDirs,
  loadApproval,
  scopeChanged,
  scopeText,
} from '../../phase/io';
import { lockIssues } from '../../gate/io';
import { fail, ok, warn, type Finding, type Tracked } from '../finding';
import { git } from './git';

export const gateCommandsCheck = ({ root, phase }: Tracked): Finding[] => {
  const { checks } = loadConfig(root);
  const runs = gateRuns(root, phase);
  if (!checks.length && !runs.length) {
    return [
      fail(
        'no checks configured and no **Gate runs:** in the scope, so the gate cannot pass. Add your test commands to "checks" in .phaseproof/config.json',
      ),
    ];
  }
  const count = checks.length + runs.length;
  return [ok(`gate runs ${count} command${count === 1 ? '' : 's'}`)];
};

const lineProblems = (scope: string, phase: string): Finding[] =>
  [SCOPE_LINES.goal, SCOPE_LINES.doneWhen].flatMap((name) => {
    const value = scopeField(scope, name);
    if (value === null) return [warn(`scope.md of phase ${phase} has no **${name}:** line`)];
    if (value || scopeList(scope, name).length) return [];
    return [warn(`**${name}:** in scope.md of phase ${phase} is empty`)];
  });

export const phaseFolderCheck = ({ root, phase }: Tracked): Finding[] => {
  const folders = phaseDirs(root, phase);
  if (folders.length > 1) return [fail(`phase ${phase} has ${folders.length} folders. Keep one`)];
  if (!folders.length) {
    return [
      warn(`phase ${phase} has no folder yet. Plan it with /phaseproof:phase ${phase} <name>`),
    ];
  }
  const [folder = ''] = folders;
  const long = longDocument(folder);
  if (long !== null) return [fail(`${long} of phase ${phase} is over 10 MB. Cut it down`)];
  const scope = scopeText(root, phase);
  return scope ? lineProblems(scope, phase) : [warn(`phase ${phase} has no scope.md yet`)];
};

const goneBase = ({ root, phase, inGit }: Tracked): Finding[] => {
  const approval = readJson(approvalFile(root, phase), {}) ?? {};
  const base = field(approval, 'base') ?? field(approval, 'head');
  const isGone =
    inGit &&
    typeof base === 'string' &&
    git(root, ['cat-file', '-e', `${base}^{commit}`]).status !== 0;
  if (!isGone) return [];
  return [
    warn(
      `the approval's base commit ${base.slice(0, 12)} is gone (rebase or gc). /phaseproof:approve ${phase} --new-base records a new one`,
    ),
  ];
};

const stale = (tracked: Tracked): Finding[] => {
  const { root, phase } = tracked;
  const scope = scopeChanged(root, phase)
    ? [
        warn(
          `phase ${phase} changed since approval, so code is closed until the owner approves again`,
        ),
      ]
    : [];
  const config = configChanged(root, phase)
    ? [
        warn(
          `the ${configWhat(root)} changed since phase ${phase} was approved, so code is closed until the owner approves again`,
        ),
      ]
    : [];
  return [...scope, ...config, ...goneBase(tracked)];
};

// A lock that cannot hold stops the approval, so before it this is a failure.
export const approvalCheck = (tracked: Tracked): Finding[] => {
  const { root, phase } = tracked;
  const approved = existsSync(approvalFile(root, phase));
  const locks = lockIssues(root, phase).map(approved ? warn : fail);
  if (approved && !loadApproval(root, phase)) {
    const file = `.phaseproof/approvals/phase-${phase}.json`;
    return [
      ...locks,
      fail(
        `${file} cannot be read, so code is closed until the owner puts it back, or approves again and has only later changes compared`,
      ),
    ];
  }
  return approved ? [...locks, ...stale(tracked)] : locks;
};
