export const OWNER_ONLY = [{ action: 'approve' }, { action: 'allow' }];

const label = (entry) => [entry.action, entry.sub, entry.flag].filter(Boolean).join(' ');

export function ownerAction(command, list = OWNER_ONLY) {
  const raw = String(command ?? '');
  for (const e of list) {
    if (/\bxargs\b/u.test(raw) && /phaseproof\.mjs/iu.test(raw) && !e.sub && !e.flag && new RegExp(`\\b${e.action}\\b`, 'iu').test(raw)) return label(e);
    for (const m of raw.matchAll(new RegExp(`phaseproof\\.mjs["']?\\s+(?:--\\s+)?${e.action}\\b`, 'giu'))) {
      const rest = raw.slice(m.index + m[0].length).split(/[;|&\n]/u)[0].split(/\s+/u).filter(Boolean);
      if ((!e.sub || rest[0] === e.sub) && (!e.flag || rest.includes(e.flag))) return label(e);
    }
  }
  return null;
}

export const ownerSkill = (action) => `/phaseproof:${action.split(' ')[0]}`;
