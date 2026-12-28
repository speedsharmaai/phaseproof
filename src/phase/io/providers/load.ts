import { isRecord } from '../../../kernel';
import { readSettings, resolveProgram } from '../../../kernel/io';
import { ppPath } from '../../files';
import { CONFIG_KEYS } from '../../names';
import { where } from '../../providers/describe';
import { resolveProviders, type Providers } from '../../providers/resolve';
import type { Provider } from '../../providers/settings';
import { allowState } from './allowed';

export const loadProviders = (root: string): Providers => {
  const raw = readSettings(ppPath(root, 'config.json'), {});
  return resolveProviders(isRecord(raw) ? raw[CONFIG_KEYS.providers] : undefined);
};

const missing = (root: string, provider: Provider, env: NodeJS.ProcessEnv): string | null => {
  if (provider.kind === 'command') {
    const program = provider.command[0] ?? '';
    return resolveProgram(root, program, env) ? null : `${program} not on PATH`;
  }
  return provider.keyEnv && !env[provider.keyEnv] ? `${provider.keyEnv} is not set` : null;
};

export type ProviderRow = {
  readonly name: string;
  readonly kind: string;
  readonly where: string;
  readonly state: string;
  readonly ready: string;
};

export const providerRows = (root: string, env: NodeJS.ProcessEnv = process.env): ProviderRow[] =>
  Object.entries(loadProviders(root).providers).map(([name, provider]) => {
    const lack = missing(root, provider, env);
    return {
      name,
      kind: provider.kind,
      where: where(provider),
      state: allowState(root, provider, name),
      ready: lack ? `not ready: ${lack}` : 'ready',
    };
  });
