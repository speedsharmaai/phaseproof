// The parser of the "roles" section of the config.
import { isOneOf, isRecord } from '../../kernel';
import type { Problem } from '../providers/validate';
import { isRefused, OUTSIDE_MODEL, outsideOf, providerProblem, unknownFields } from './outside';
import type { Context, Entry, Known, Outsiders } from './outside';
import { DEFAULTS, EFFORTS, ENTRY_KEYS, MODELS, ROLES, type RoleName, type Row } from './table';

const LISTS: readonly string[] = ['doc-reviewer', 'code-reviewer'];

type Head = { readonly row: Row; readonly problems: readonly Problem[] };

const firstReviewer = (row: Row, entry: Entry, at: Position): Head => {
  if (!LISTS.includes(row.role)) {
    const message = 'is only for doc-reviewer and code-reviewer';
    return { row, problems: [{ key: `${at.prefix}.provider`, message }] };
  }
  const message =
    'is not a setting of a first reviewer that names a provider. Use "provider" and "model"';
  const { provider, model } = entry;
  const problems = [
    ...unknownFields(at.prefix, entry, { fields: ENTRY_KEYS.first, message }),
    ...providerProblem(at.prefix, provider, at.context.known),
  ];
  if (typeof model !== 'string' || !OUTSIDE_MODEL.test(model)) {
    const wanted = "must be the provider's model name (letters, digits and . : / @ + - only)";
    return { row, problems: [...problems, { key: `${at.prefix}.model`, message: wanted }] };
  }
  const isSound = problems.length === 0 && !isRefused(at.prefix, at.context.refused);
  if (!isSound || typeof provider !== 'string') return { row, problems };
  return { row: { ...row, first: { provider, model }, source: 'config' }, problems };
};

const chosenModel = (row: Row, model: unknown, prefix: string): Head => {
  if (model === undefined) return { row, problems: [] };
  if (typeof model === 'string' && isOneOf(MODELS, model)) {
    return { row: { ...row, model, source: 'config' }, problems: [] };
  }
  const message =
    `${JSON.stringify(model)} is not a model. Use one of ${MODELS.join(', ')} ` +
    '(aliases only, not full model IDs)';
  return { row, problems: [{ key: `${prefix}.model`, message }] };
};

const chosenEffort = (row: Row, effort: unknown, prefix: string): Head => {
  if (effort === undefined) return { row, problems: [] };
  if (typeof effort === 'string' && isOneOf(EFFORTS, effort)) {
    return { row: { ...row, effort, source: 'config' }, problems: [] };
  }
  const known = EFFORTS.join(', ');
  const message = `${JSON.stringify(effort)} is not an effort level. Use one of ${known}`;
  return { row, problems: [{ key: `${prefix}.effort`, message }] };
};

const tierChoice = (row: Row, entry: Entry, prefix: string): Head => {
  const message = 'is not a setting. Use "model" and "effort"';
  const fields = unknownFields(prefix, entry, { fields: ENTRY_KEYS.role, message });
  const model = chosenModel(row, entry['model'], prefix);
  const effort = chosenEffort(model.row, entry['effort'], prefix);
  return { row: effort.row, problems: [...fields, ...model.problems, ...effort.problems] };
};

type Position = { readonly prefix: string; readonly context: Context };

// The entry for the tool's own reviewer, or for any other role.
const headOf = (row: Row, entry: unknown, at: Position): Head => {
  if (!isRecord(entry)) {
    const message = 'must be an object like {"model": "sonnet", "effort": "high"}';
    return { row, problems: [{ key: at.prefix, message }] };
  }
  return entry['provider'] === undefined
    ? tierChoice(row, entry, at.prefix)
    : firstReviewer(row, entry, at);
};

type Resolved = Head & Outsiders;

const listProblem = (name: RoleName, entries: readonly unknown[]): string | null => {
  if (!LISTS.includes(name)) {
    return 'takes one entry, not a list. Only doc-reviewer and code-reviewer take a list';
  }
  return entries.length > 0 ? null : "is an empty list. The first entry is the tool's own reviewer";
};

const resolveList = (row: Row, entries: readonly unknown[], context: Context): Resolved => {
  const prefix = `roles.${row.role}`;
  const message = listProblem(row.role, entries);
  if (message) return { row, problems: [{ key: prefix, message }], outside: [] };
  const others = outsideOf(row.role, entries.slice(1), context);
  const head = headOf(row, entries[0], { prefix: `${prefix}.0`, context });
  return {
    row: head.row,
    problems: [...others.problems, ...head.problems],
    outside: others.outside,
  };
};

const resolveRole = (name: RoleName, entry: unknown, context: Context): Resolved => {
  const row: Row = { role: name, ...DEFAULTS[name], source: 'default' };
  if (entry === undefined) return { row, problems: [], outside: [] };
  if (Array.isArray(entry)) return resolveList(row, entry, context);
  return { ...headOf(row, entry, { prefix: `roles.${name}`, context }), outside: [] };
};

const sectionProblems = (raw: unknown, given: Entry): readonly Problem[] => {
  const notObject =
    raw !== undefined && !isRecord(raw)
      ? [{ key: 'roles', message: 'must be an object with one entry per role' }]
      : [];
  const unknown = Object.keys(given)
    .filter((name) => !isOneOf(ROLES, name))
    .map((name) => ({
      key: `roles.${name}`,
      message: `is not a role. Roles: ${ROLES.join(', ')}`,
    }));
  return [...notObject, ...unknown];
};

export type Section = {
  readonly table: Row[];
  readonly problems: Problem[];
  readonly outside: Outsiders['outside'];
};

export const resolveRoles = (raw: unknown, known?: Known): Section => {
  const given = isRecord(raw) ? raw : {};
  const ofSection = sectionProblems(raw, given);
  const context = { known, refused: ofSection.map((problem) => problem.key) };
  const roles = ROLES.map((name) => resolveRole(name, given[name], context));
  return {
    table: roles.map((role) => role.row),
    problems: [...ofSection, ...roles.flatMap((role) => role.problems)],
    outside: roles.flatMap((role) => role.outside),
  };
};
