import { uninstallHost } from '../../../install/io';
import { DONE, type Outcome } from '../../outcome';
import { requireActive, type Context } from '../context';
import { asRefusal } from '../refusals';
import { hostNamed } from './install';

export const uninstall = (root: string, args: readonly string[], { say }: Context): Outcome => {
  requireActive(root);
  const host = hostNamed(args, 'uninstall');
  asRefusal(() => uninstallHost(root, host, say));
  return DONE;
};
