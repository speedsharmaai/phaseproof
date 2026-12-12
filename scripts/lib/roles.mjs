import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { padPhase, sha256 } from './project.mjs';

export const ROLES = ['researcher', 'explorer', 'builder', 'doc-reviewer', 'design-reviewer', 'code-reviewer', 'ship-verifier'];
export const MODELS = ['haiku', 'sonnet', 'opus', 'fable'];
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
export const REVIEWERS = ['doc-reviewer', 'design-reviewer', 'code-reviewer'];

const role = (model, effort) => ({ model, effort });

export const DEFAULTS = {
  researcher: role('haiku', 'medium'),
  explorer: role('haiku', 'medium'),
  builder: role('sonnet', 'medium'),
  'doc-reviewer': role('opus', 'high'),
  'design-reviewer': role('opus', 'high'),
  'code-reviewer': role('opus', 'high'),
  'ship-verifier': role('sonnet', 'medium'),
};

export const PRESETS = {
  default: DEFAULTS,
  lean: {
    ...DEFAULTS,
    'doc-reviewer': role('sonnet', 'high'),
    'design-reviewer': role('sonnet', 'high'),
    'code-reviewer': role('sonnet', 'high'),
  },
  max: {
    ...DEFAULTS,
    builder: role('opus', 'high'),
    'doc-reviewer': role('fable', 'high'),
    'design-reviewer': role('fable', 'high'),
    'code-reviewer': role('fable', 'high'),
    'ship-verifier': role('opus', 'medium'),
  },
};

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const tier = (model) => MODELS.indexOf(model);
const list = (values) => values.join(', ');

export function resolveRoles(raw) {
  const problems = [];
  const given = isObject(raw) ? raw : {};
  if (raw !== undefined && !isObject(raw)) problems.push({ key: 'roles', message: 'must be an object with one entry per role' });
  for (const name of Object.keys(given)) {
    if (!ROLES.includes(name)) problems.push({ key: `roles.${name}`, message: `is not a role. Roles: ${list(ROLES)}` });
  }
  const table = ROLES.map((name) => {
    const entry = given[name];
    const row = { role: name, ...DEFAULTS[name], source: 'default' };
    if (entry === undefined) return row;
    if (!isObject(entry)) {
      problems.push({ key: `roles.${name}`, message: 'must be an object like {"model": "sonnet", "effort": "high"}' });
      return row;
    }
    for (const field of Object.keys(entry)) {
      if (field !== 'model' && field !== 'effort') problems.push({ key: `roles.${name}.${field}`, message: 'is not a setting. Use "model" and "effort"' });
    }
    if (entry.model !== undefined) {
      if (MODELS.includes(entry.model)) Object.assign(row, { model: entry.model, source: 'config' });
      else problems.push({ key: `roles.${name}.model`, message: `${JSON.stringify(entry.model)} is not a model. Use one of ${list(MODELS)} (aliases only, not full model IDs)` });
    }
    if (entry.effort !== undefined) {
      if (EFFORTS.includes(entry.effort)) Object.assign(row, { effort: entry.effort, source: 'config' });
      else problems.push({ key: `roles.${name}.effort`, message: `${JSON.stringify(entry.effort)} is not an effort level. Use one of ${list(EFFORTS)}` });
    }
    return row;
  });
  return { table, problems };
}

export function readRolesSection(root) {
  try {
    const raw = JSON.parse(readFileSync(join(root, '.phaseproof', 'config.json'), 'utf8'));
    return isObject(raw) && Object.hasOwn(raw, 'roles') ? { present: true, raw: raw.roles } : { present: false };
  } catch {
    return { present: false };
  }
}

export function loadRoles(root) {
  const section = readRolesSection(root);
  return { present: section.present, ...resolveRoles(section.present ? section.raw : undefined) };
}

export const signedRoles = (table) => table.map(({ role: name, model, effort }) => [name, model, effort]);

export const differsFromDefaults = (table) => table.filter((r) => r.model !== DEFAULTS[r.role].model || r.effort !== DEFAULTS[r.role].effort);

export const describeRole = (r) => `${r.role} ${r.model}/${r.effort}`;

export function weakReviewers(table) {
  const builder = table.find((r) => r.role === 'builder');
  return table.filter((r) => REVIEWERS.includes(r.role) && tier(r.model) < tier(builder.model));
}

export function weakReviewerNote(table) {
  const weak = weakReviewers(table);
  if (!weak.length) return null;
  const builder = table.find((r) => r.role === 'builder');
  return `${weak.map((r) => `${r.role} (${r.model})`).join(', ')} ${weak.length === 1 ? 'is' : 'are'} on a lower tier than the builder (${builder.model}). Allowed, but the reviewer then knows less than the model it checks.`;
}

export function formatRoles(table) {
  const rows = [{ role: 'role', model: 'model', effort: 'effort', source: 'source' }, ...table];
  const width = (key) => Math.max(...rows.map((r) => r[key].length));
  const widths = { role: width('role'), model: width('model'), effort: width('effort') };
  return rows.map((r) => `${r.role.padEnd(widths.role)}  ${r.model.padEnd(widths.model)}  ${r.effort.padEnd(widths.effort)}  ${r.source}`).join('\n');
}

export const appliedFile = (root) => join(root, '.phaseproof', 'runs', 'roles-applied.jsonl');

const PLUGIN_AGENT = /^phaseproof:([a-z-]+)$/;

export function roleForAgent(subagentType) {
  const m = PLUGIN_AGENT.exec(String(subagentType ?? ''));
  return m && ROLES.includes(m[1]) ? m[1] : null;
}

const readPhase = (phase) => {
  try {
    return padPhase(phase);
  } catch {
    return null;
  }
};

export function readApproval(root, phase) {
  try {
    return phase ? JSON.parse(readFileSync(join(root, '.phaseproof', 'approvals', `phase-${phase}.json`), 'utf8')) : null;
  } catch {
    return null;
  }
}

const validRow = (r) => Boolean(r) && MODELS.includes(r.model) && EFFORTS.includes(r.effort);

export const signedRow = (approval, name) => {
  const row = Array.isArray(approval?.roles) ? approval.roles.find((r) => r?.role === name) : null;
  return validRow(row) ? row : null;
};

const BEFORE_SIGNATURE = ['doc-reviewer', 'design-reviewer'];

function runningRow(root, name, phase) {
  if (BEFORE_SIGNATURE.includes(name)) {
    const section = readRolesSection(root);
    return section.present ? resolveRoles(section.raw).table.find((r) => r.role === name) : null;
  }
  const approval = readApproval(root, phase);
  if (approval) return signedRow(approval, name);
  const section = readRolesSection(root);
  return section.present ? resolveRoles(section.raw).table.find((r) => r.role === name) : null;
}

function append(root, entry) {
  try {
    mkdirSync(dirname(appliedFile(root)), { recursive: true });
    appendFileSync(appliedFile(root), `${JSON.stringify(entry)}\n`);
  } catch {
    // the call is still changed; only the record is missing
  }
}

export function roleCall(root, toolInput, { phase = null, toolUseId = null, now = new Date() } = {}) {
  const name = roleForAgent(toolInput?.subagent_type);
  if (!name) return null;
  phase = readPhase(phase);
  if (!phase && !BEFORE_SIGNATURE.includes(name)) {
    if (readRolesSection(root).present || existsSync(appliedFile(root))) {
      append(root, { at: now.toISOString(), phase: null, role: name, agent: toolInput.subagent_type, model: toolInput.model ?? null, effort: toolInput.effort ?? null, applied: false, toolUseId });
    }
    return null;
  }
  const row = runningRow(root, name, phase);
  if (!row) return null;
  const { model, effort } = row;
  append(root, { at: now.toISOString(), phase, role: name, agent: toolInput.subagent_type, model, effort, toolUseId });
  return { ...toolInput, model, effort };
}

const recordLines = (root) => {
  try {
    return readFileSync(appliedFile(root), 'utf8').split('\n').filter(Boolean);
  } catch {
    return [];
  }
};

const digest = (lines) => sha256(lines.join('\n'));

export function appliedState(root) {
  const lines = recordLines(root);
  return { appliedCount: lines.length, appliedDigest: digest(lines) };
}

const WORKING = ROLES.filter((r) => !BEFORE_SIGNATURE.includes(r));

export function unsignedStart(root, phase, approval) {
  if (!Array.isArray(approval?.roles) || !Number.isInteger(approval.appliedCount)) return null;
  const lines = recordLines(root);
  if (lines.length < approval.appliedCount || (approval.appliedDigest && digest(lines.slice(0, approval.appliedCount)) !== approval.appliedDigest)) {
    return `the record of agent starts (${lines.length} lines) no longer begins with the ${approval.appliedCount} lines the approval saw: it was rewound or replaced`;
  }
  for (const line of lines.slice(approval.appliedCount)) {
    try {
      const e = JSON.parse(line);
      const signed = WORKING.includes(e.role) ? signedRow(approval, e.role) : null;
      if (!signed) continue;
      if (e.phase !== phase) return `${e.role} was started for phase ${e.phase ?? 'none'} (${e.model ?? 'none'}/${e.effort ?? 'none'}) but the approval signed ${signed.model}/${signed.effort} for phase ${phase}`;
      if (signed.model !== e.model || signed.effort !== e.effort) return `${e.role} was started on ${e.model}/${e.effort} but the approval signed ${signed.model}/${signed.effort}`;
    } catch {
      // a damaged line is skipped
    }
  }
  return null;
}

export function appliedFor(root, name, phase) {
  let found = null;
  let text = '';
  try {
    text = readFileSync(appliedFile(root), 'utf8');
  } catch {
    return null;
  }
  for (const line of text.split('\n')) {
    try {
      const e = JSON.parse(line);
      if (e.role === name && e.phase === phase && MODELS.includes(e.model) && EFFORTS.includes(e.effort)) found = e;
    } catch {
      // a damaged line is skipped
    }
  }
  return found && { model: found.model, effort: found.effort };
}
