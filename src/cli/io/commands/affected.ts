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

type Call = { readonly folder: string; readonly asked: Asked; readonly found: Affected };

// Without a base the files the scope names are still worth printing.
const inPhase = (approval: Approval, { folder, asked, found }: Call): Outcome => {
  const phased = phaseDependents(approval, found);
  if (phased.state === 'named') {
    const { why } = phased;
    if (why.reason === 'no-base' || why.reason === 'git-failed') {
      return refuse(affectedRefusal(why, asked.base));
    }
  }
  const top = phased.state === 'compared' ? phased.root : rootOf(folder);
  return printed(dependentsReport({ phased, asked, startsAt: startOf(top, folder) }));
};

export const affected: Command = (root, args, { folder = root }) => {
  const asked = affectedArgs(args) ?? refuse(AFFECTED_USAGE);
  const found = listAffected(folder, asked.base);
  const approval = approvalWithLines(folder);
  if (approval) return inPhase(approval, { folder, asked, found });
  if (!found.ok) return refuse(affectedRefusal(found, asked.base));
  const { root: top, base, changes, entries } = found;
  const startsAt = startOf(top, folder);
  const listing = { since: base, asked, changed: changes.length, entries, startsAt };
  return printed(affectedReport(listing));
};
