import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { padPhase, sha256 } from './project.mjs';
import { loadProviders, settingsHash } from './providers.mjs';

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

const LISTS = ['doc-reviewer', 'code-reviewer'];
const OUTSIDE_MODEL = /^[\w.:/@+-]{1,100}$/;

function outsideEntry(name, i, entry, known, problems) {
  const key = `roles.${name}.${i}`;
  if (!isObject(entry)) return problems.push({ key, message: 'must be an object like {"provider": "ollama", "model": "llama3.1:8b", "required": true}' });
  for (const field of Object.keys(entry)) {
    if (!['provider', 'model', 'required'].includes(field)) problems.push({ key: `${key}.${field}`, message: 'is not a setting of an outside reviewer. Use "provider", "model" and "required"' });
  }
  if (typeof entry.provider !== 'string' || !entry.provider) problems.push({ key: `${key}.provider`, message: 'must name a provider' });
  else if (known && !known.includes(entry.provider)) problems.push({ key: `${key}.provider`, message: `${JSON.stringify(entry.provider)} is not a provider. Known: ${list(known)}` });
  if (typeof entry.model !== 'string' || !OUTSIDE_MODEL.test(entry.model)) problems.push({ key: `${key}.model`, message: 'must be the provider\'s model name, written in the role (letters, digits and . : / @ + - only)' });
  if (entry.required !== undefined && typeof entry.required !== 'boolean') problems.push({ key: `${key}.required`, message: 'must be true or false' });
  return null;
}

export function resolveRoles(raw, known) {
  const problems = [];
  const outside = [];
  const given = isObject(raw) ? raw : {};
  if (raw !== undefined && !isObject(raw)) problems.push({ key: 'roles', message: 'must be an object with one entry per role' });
  for (const name of Object.keys(given)) {
    if (!ROLES.includes(name)) problems.push({ key: `roles.${name}`, message: `is not a role. Roles: ${list(ROLES)}` });
  }
  const table = ROLES.map((name) => {
    const row = { role: name, ...DEFAULTS[name], source: 'default' };
    let entry = given[name];
    if (entry === undefined) return row;
    let prefix = `roles.${name}`;
    if (Array.isArray(entry)) {
      if (!LISTS.includes(name)) {
        problems.push({ key: prefix, message: 'takes one entry, not a list. Only doc-reviewer and code-reviewer take a list' });
        return row;
      }
      if (!entry.length) {
        problems.push({ key: prefix, message: 'is an empty list. The first entry is the tool\'s own reviewer' });
        return row;
      }
      const seen = new Set();
      entry.slice(1).forEach((extra, i) => {
        outsideEntry(name, i + 1, extra, known, problems);
        if (isObject(extra) && typeof extra.provider === 'string') {
          if (seen.has(extra.provider)) problems.push({ key: `${prefix}.${i + 1}.provider`, message: `${extra.provider} is listed twice for ${name}` });
          seen.add(extra.provider);
          if (typeof extra.model === 'string' && !problems.some((p) => p.key.startsWith(`${prefix}.${i + 1}.`))) outside.push({ role: name, provider: extra.provider, model: extra.model, required: extra.required === true });
        }
      });
      prefix = `${prefix}.0`;
      entry = entry[0];
    }
    if (!isObject(entry)) {
      problems.push({ key: prefix, message: 'must be an object like {"model": "sonnet", "effort": "high"}' });
      return row;
    }
    if (entry.provider !== undefined && entry.fetch !== true) problems.push({ key: `${prefix}.provider`, message: 'is not allowed on the first entry unless it also says "fetch": true, which means the script fetches this review itself. Without it the first entry is the tool\'s own reviewer; put outside providers after it in the list' });
    if (entry.provider !== undefined && entry.fetch === true) {
      if (!LISTS.includes(name)) {
        problems.push({ key: `${prefix}.provider`, message: 'is only for doc-reviewer and code-reviewer' });
        return row;
      }
      for (const field of Object.keys(entry)) {
        if (!['provider', 'model', 'fetch'].includes(field)) problems.push({ key: `${prefix}.${field}`, message: 'is not a setting of a first reviewer that names a provider. Use "provider", "model" and "fetch"' });
      }
      if (typeof entry.provider !== 'string' || !entry.provider) problems.push({ key: `${prefix}.provider`, message: 'must name a provider' });
      else if (known && !known.includes(entry.provider)) problems.push({ key: `${prefix}.provider`, message: `${JSON.stringify(entry.provider)} is not a provider. Known: ${list(known)}` });
      if (typeof entry.model !== 'string' || !OUTSIDE_MODEL.test(entry.model)) problems.push({ key: `${prefix}.model`, message: 'must be the provider\'s model name (letters, digits and . : / @ + - only)' });
      else if (!problems.some((p) => p.key.startsWith(`${prefix}.`))) Object.assign(row, { first: { provider: entry.provider, model: entry.model }, source: 'config' });
      return row;
    }
    for (const field of Object.keys(entry)) {
      if (field !== 'model' && field !== 'effort' && field !== 'provider') problems.push({ key: `${prefix}.${field}`, message: 'is not a setting. Use "model" and "effort"' });
    }
    if (entry.model !== undefined) {
      if (MODELS.includes(entry.model)) Object.assign(row, { model: entry.model, source: 'config' });
      else problems.push({ key: `${prefix}.model`, message: `${JSON.stringify(entry.model)} is not a model. Use one of ${list(MODELS)} (aliases only, not full model IDs)` });
    }
    if (entry.effort !== undefined) {
      if (EFFORTS.includes(entry.effort)) Object.assign(row, { effort: entry.effort, source: 'config' });
      else problems.push({ key: `${prefix}.effort`, message: `${JSON.stringify(entry.effort)} is not an effort level. Use one of ${list(EFFORTS)}` });
    }
    return row;
  });
  return { table, problems, outside };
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
  const { providers, problems: providerProblems } = loadProviders(root);
  const resolved = resolveRoles(section.present ? section.raw : undefined, Object.keys(providers));
  const outside = resolved.outside.map((o) => ({ ...o, settings: providers[o.provider] ? settingsHash(providers[o.provider]) : null }));
  const table = resolved.table.map((r) => {
    const mine = outside.filter((o) => o.role === r.role);
    const first = r.first && { ...r.first, settings: providers[r.first.provider] ? settingsHash(providers[r.first.provider]) : null };
    return { ...r, ...(first ? { first } : {}), ...(mine.length ? { outside: mine } : {}) };
  });
  return { present: section.present, table, outside, problems: [...resolved.problems, ...(outside.length || table.some((r) => r.first) ? providerProblems : [])] };
}

export const signedRoles = (table) =>
  table.map(({ role: name, model, effort, outside, first }) => {
    const row = outside?.length ? [name, model, effort, outside.map((o) => [o.provider, o.model, o.required, o.settings])] : [name, model, effort];
    return first ? [...(row.length === 3 ? [...row, []] : row), [first.provider, first.model, first.settings]] : row;
  });

export const differsFromDefaults = (table) => table.filter((r) => r.model !== DEFAULTS[r.role].model || r.effort !== DEFAULTS[r.role].effort);

export const describeRole = (r) => `${r.role} ${r.model}/${r.effort}`;

export function weakReviewers(table) {
  const builder = table.find((r) => r.role === 'builder');
  return table.filter((r) => REVIEWERS.includes(r.role) && !r.first && tier(r.model) < tier(builder.model));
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
  return rows
    .flatMap((r) => [`${r.role.padEnd(widths.role)}  ${r.model.padEnd(widths.model)}  ${r.effort.padEnd(widths.effort)}  ${r.source}`, ...(r.outside ?? []).map((o) => `${' '.repeat(widths.role)}  + ${o.provider} ${o.model}, ${o.required ? 'required' : 'advisory'}`)])
    .join('\n');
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
