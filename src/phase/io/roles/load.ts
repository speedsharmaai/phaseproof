import { isRecord } from '../../../kernel';
import { readSettings } from '../../../kernel/io';
import { ppPath } from '../../files';
import { CONFIG_KEYS } from '../../names';
import { assembleRoles, type RawSection, type Roles } from '../../roles/assemble';
import { loadProviders } from '../providers/load';

export const readRolesSection = (root: string): RawSection => {
  const raw = readSettings(ppPath(root, 'config.json'), null);
  return isRecord(raw) && Object.hasOwn(raw, CONFIG_KEYS.roles)
    ? { present: true, raw: raw[CONFIG_KEYS.roles] }
    : { present: false };
};

export const loadRoles = (root: string): Roles =>
  assembleRoles(readRolesSection(root), loadProviders(root));
