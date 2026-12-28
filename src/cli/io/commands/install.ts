import { refuse } from '../../../closing';
import { LIMITS, type HostName } from '../../../install';
import { installHost } from '../../../install/io';
import { isOneOf } from '../../../kernel';
import { HOST_NAMES } from '../../../phase';
import { printed, type Outcome } from '../../outcome';
import { requireActive, type Context } from '../context';
import { asRefusal } from '../refusals';

export const hostNamed = (args: readonly string[], command: string): HostName => {
  const [host] = args;
  if (args.length !== 1 || !isOneOf(HOST_NAMES, host)) {
    refuse(`usage: phaseproof ${command} <${HOST_NAMES.join('|')}>`);
  }
  return host;
};

export const install = (root: string, args: readonly string[], { say }: Context): Outcome => {
  requireActive(root);
  const host = hostNamed(args, 'install');
  asRefusal(() => installHost(root, host, say));
  return printed(LIMITS[host].join('\n'));
};
