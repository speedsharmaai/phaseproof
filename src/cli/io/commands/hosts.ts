import { refuse } from '../../../closing';
import { formatHosts, hostsTable } from '../../../install';
import { installedHosts, isActive } from '../../../phase/io';
import { printed, type Outcome } from '../../outcome';

export const hosts = (root: string, args: readonly string[]): Outcome => {
  if (args.length) refuse('usage: phaseproof hosts');
  return printed(formatHosts(hostsTable(), isActive(root) ? installedHosts(root) : []));
};
