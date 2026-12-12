export const OWNER_ONLY = [{ action: 'approve' }, { action: 'allow' }, { action: 'install' }, { action: 'uninstall' }];

// Entries that need a flag too. `hosts` alone is read-only, so these are kept out of the list of words that are refused wherever they appear.
export const OWNER_FLAGGED = [{ action: 'hosts', flag: '--record' }];

const label = (entry) => [entry.action, entry.sub, entry.flag].filter(Boolean).join(' ');

export function ownerAction(command, list = [...OWNER_ONLY, ...OWNER_FLAGGED]) {
  const raw = String(command ?? '');
  for (const e of list) {
    if (!e.sub && !e.flag && raw.split(/;|&&|\|\||\n/u).some((piece) => /\bxargs\b/u.test(piece) && /phaseproof\.mjs/iu.test(piece) && new RegExp(`\\b${e.action}\\b`, 'iu').test(piece))) return label(e);
    for (const m of raw.matchAll(new RegExp(`phaseproof\\.mjs["']?\\s+(?:--\\s+)?${e.action}\\b`, 'giu'))) {
      const rest = raw.slice(m.index + m[0].length).split(/[;|&\n]/u)[0].split(/\s+/u).filter(Boolean);
      if ((!e.sub || rest[0] === e.sub) && (!e.flag || rest.includes(e.flag))) return label(e);
    }
  }
  return null;
}

export const ownerSkill = (action) => `/phaseproof:${action.split(' ')[0]}`;
