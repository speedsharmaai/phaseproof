// `affected`: the files that use what was changed and were not changed. Needs no `init`.
import { approvalWithLines, listAffected, phaseDependents, rootOf } from '../../../affected/io';
import type { Affected } from '../../../affected/io';
import { refuse } from '../../../closing';
import { toProjectPath } from '../../../kernel/io';
import type { Approval } from '../../../phase';
import {
  AFFECTED_USAGE,
  affectedArgs,
  affectedRefusal,
  affectedReport,
  type Asked,
} from '../../affected-words';
import { dependentsReport } from '../../dependent-words';
import { printed, type Outcome } from '../../outcome';
import type { Command } from '../context';

const startOf = (top: string, folder: string): string | null =>
  toProjectPath(top, folder) === null ? null : top;

type Call = {
  readonly folder: string;
  readonly asked: Asked;
  readonly found: Exclude<Affected, { reason: 'no-base' }>;
};

// Without a base the files the scope names are still worth printing.
const inPhase = (approval: Approval, { folder, asked, found }: Call): Outcome => {
  const phased = phaseDependents({ root: rootOf(folder), approval }, found);
  if (phased.state === 'failed') {
    return refuse(affectedRefusal({ reason: 'git-failed', error: phased.error }, asked.base));
  }
  const startsAt = startOf(rootOf(folder), folder);
  return printed(dependentsReport({ phased, asked, startsAt }));
};

export const affected: Command = (root, args, { folder = root }) => {
  const asked = affectedArgs(args) ?? refuse(AFFECTED_USAGE);
  const found = listAffected(folder, asked.base);
  if (!found.ok && found.reason === 'no-base') return refuse(affectedRefusal(found, asked.base));
  const approval = approvalWithLines(folder);
  if (approval) return inPhase(approval, { folder, asked, found });
  if (!found.ok) return refuse(affectedRefusal(found, asked.base));
  const { root: top, base, changes, entries, common, isBelowTop, lastCommit } = found;
  const startsAt = startOf(top, folder);
  const listing = { since: base, asked, changed: changes.length, entries, common, startsAt };
  return printed(affectedReport({ ...listing, isBelowTop, lastCommit }));
};
