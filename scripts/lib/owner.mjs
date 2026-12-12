// A bare action is owner-only whatever follows it. An action with a flag is owner-only only with that flag: `hosts` alone is read-only.
export const OWNER_ONLY = [{ action: 'approve' }, { action: 'allow' }, { action: 'install' }, { action: 'uninstall' }, { action: 'hosts', flag: '--record' }];

const label = (entry) => [entry.action, entry.sub, entry.flag].filter(Boolean).join(' ');

export function ownerAction(command, list = OWNER_ONLY) {
  const raw = String(command ?? '');
  for (const e of list) {
    if (!e.sub && raw.split(/;|&&|\|\||\n/u).some((piece) => /\bxargs\b/u.test(piece) && /phaseproof\.mjs/iu.test(piece) && new RegExp(`\\b${e.action}\\b`, 'iu').test(piece) && (!e.flag || piece.toLowerCase().includes(e.flag)))) return label(e);
    for (const m of raw.matchAll(new RegExp(`phaseproof\\.mjs["']?\\s+(?:--\\s+)?${e.action}\\b`, 'giu'))) {
      const rest = raw.slice(m.index + m[0].length).split(/[;|&\n]/u)[0].split(/\s+/u).filter(Boolean);
      if ((!e.sub || rest[0] === e.sub) && (!e.flag || rest.includes(e.flag))) return label(e);
    }
  }
  return null;
}

export const ownerSkill = (action) => `/phaseproof:${action.split(' ')[0]}`;
