import { existsSync } from 'node:fs';
import { refuse } from '../../../closing';
import { isRecord } from '../../../kernel';
import { readSettings, writeJson } from '../../../kernel/io';
import { formatRoles, ppPath } from '../../../phase';
import { configChanged, loadRoles } from '../../../phase/io';
import { DONE, printed, type Outcome } from '../../outcome';
import { changedRoles } from '../../roles-change';
import { requireActive, type Context } from '../context';

const readConfig = (file: string): Readonly<Record<string, unknown>> => {
  const raw = existsSync(file) ? readSettings(file, undefined) : {};
  if (!isRecord(raw)) {
    refuse(
      '.phaseproof/config.json cannot be read as a JSON object, so roles were not changed. Run: phaseproof doctor',
    );
  }
  return raw;
};

export const roles = (root: string, args: readonly string[], { say }: Context): Outcome => {
  const { phase } = requireActive(root);
  const [action, ...rest] = args;
  if (action === undefined) return printed(formatRoles(loadRoles(root).table));
  const file = ppPath(root, 'config.json');
  const raw = readConfig(file);
  const section = isRecord(raw['roles']) ? raw['roles'] : {};
  writeJson(file, { ...raw, roles: changedRoles(section, action, rest) });
  say(formatRoles(loadRoles(root).table));
  if (configChanged(root, phase)) {
    say(
      `Phase ${phase} was approved with the earlier roles, so code is now closed until the owner approves phase ${phase} again.`,
    );
  }
  return DONE;
};
