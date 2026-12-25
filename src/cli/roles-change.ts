// `roles set` and `roles preset`: the new "roles" section of config.json, from the old one.
import { refuse } from '../closing';
import { isOneOf, isRecord } from '../kernel';
import { EFFORTS, MODELS, PRESETS, ROLES, type RoleName } from '../phase';

type Section = Readonly<Record<string, unknown>>;

const USAGE = 'usage: phaseproof roles set <role> <model> [--effort <level>]';
const EITHER =
  'usage: phaseproof roles [set <role> <model> [--effort <level>] | preset <default|lean|max>]';

type Wanted = { readonly name: string; readonly model: string; readonly effort?: string };

const checked = ({ name, model, effort }: Wanted): Wanted => {
  if (!isOneOf<string>(ROLES, name)) {
    refuse(`${name} is not a role. Roles: ${ROLES.join(', ')}`);
  }
  if (!MODELS.includes(model)) {
    refuse(
      `${model} is not a model. Use one of ${MODELS.join(', ')} (aliases only, not full model IDs)`,
    );
  }
  if (effort !== undefined && !EFFORTS.includes(effort)) {
    refuse(`${effort} is not an effort level. Use one of ${EFFORTS.join(', ')}`);
  }
  return { name, model, ...(effort === undefined ? {} : { effort }) };
};

const wantedFrom = (args: readonly string[]): Wanted => {
  const at = args.indexOf('--effort');
  const effort = at === -1 ? undefined : args[at + 1];
  const words = args.filter((_, index) => at === -1 || (index !== at && index !== at + 1));
  const [name, model, ...extra] = words;
  if (at !== -1 && !effort) refuse(`--effort needs a level: ${EFFORTS.join(', ')}`);
  if (!name || !model || extra.length) refuse(USAGE);
  return checked({ name, model, ...(effort === undefined ? {} : { effort }) });
};

// The role's own entry may be the first of a list that goes on with its reviewers.
const setRole = (section: Section, { name, model, effort }: Wanted): Section => {
  const held = section[name];
  const [head, ...tail] = Array.isArray(held) ? held : [held];
  const entry = isRecord(head) ? head : {};
  const updated = { ...entry, model, ...(effort ? { effort } : {}) };
  return { ...section, [name]: tail.length ? [updated, ...tail] : updated };
};

const PRESET_TABLES: Readonly<Record<string, Partial<Record<RoleName, object>>>> = PRESETS;

const usePreset = (section: Section, args: readonly string[]): Section => {
  const [preset, ...extra] = args;
  const table = preset === undefined ? undefined : PRESET_TABLES[preset];
  if (!table || extra.length) {
    refuse(`usage: phaseproof roles preset <${Object.keys(PRESETS).join('|')}>`);
  }
  const chosen = ROLES.map((name) => [name, { ...table[name] }] as const);
  return { ...section, ...Object.fromEntries(chosen) };
};

export const changedRoles = (
  section: Section,
  action: string,
  args: readonly string[],
): Section => {
  if (action === 'set') return setRole(section, wantedFrom(args));
  if (action === 'preset') return usePreset(section, args);
  return refuse(EITHER);
};
