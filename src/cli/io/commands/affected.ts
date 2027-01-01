// `affected`: the files that use what was changed and were not changed. Needs no `init`.
import { listAffected } from '../../../affected/io';
import { refuse } from '../../../closing';
import { toProjectPath } from '../../../kernel/io';
import {
  AFFECTED_USAGE,
  affectedArgs,
  affectedRefusal,
  affectedReport,
} from '../../affected-words';
import { printed } from '../../outcome';
import type { Command } from '../context';

export const affected: Command = (root, args, { folder = root }) => {
  const asked = affectedArgs(args) ?? refuse(AFFECTED_USAGE);
  const found = listAffected(folder, asked.base);
  if (!found.ok) return refuse(affectedRefusal(found, asked.base));
  const { root: top, base, changes, entries } = found;
  const startsAt = toProjectPath(top, folder) === null ? null : top;
  const listing = { since: base, asked, changed: changes.length, entries, startsAt };
  return printed(affectedReport(listing));
};
