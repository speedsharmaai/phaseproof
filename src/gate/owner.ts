// The actions only the owner may take, and the plain spellings of the script that run one.

export type OwnerEntry = {
  readonly action: string;
  readonly sub?: string;
  readonly flag?: string;
};

export const OWNER_ONLY: readonly OwnerEntry[] = [
  { action: 'approve' },
  { action: 'allow' },
  { action: 'install' },
  { action: 'uninstall' },
];

// Running the simulation with the network on sends real requests with real keys. It has no skill:
// the owner types it in a terminal.
export const ONLINE_ONLY = [
  { action: 'sim', sub: 'run', flag: '--online' },
  { action: 'sim', sub: 'up', flag: '--online' },
] as const satisfies readonly OwnerEntry[];

export const OWNER_WORDS: readonly string[] = [
  ...OWNER_ONLY.map((entry) => entry.action),
  ...new Set(ONLINE_ONLY.map((entry) => entry.flag)),
];

export const onlineSim = (name: string, args: readonly string[]): boolean =>
  name === 'sim' && ONLINE_ONLY.some((entry) => entry.sub === args[0]) && args.includes('--online');

export const ownerSkill = (action: string): string => `/phaseproof:${action.split(' ')[0]}`;

const label = ({ action, sub, flag }: OwnerEntry): string =>
  [action, sub, flag].filter(Boolean).join(' ');

// `echo approve | xargs node phaseproof.mjs`: the action arrives on standard input.
const arrivesByXargs = (command: string, { action, sub, flag }: OwnerEntry): boolean => {
  if (sub || flag) return false;
  const named = new RegExp(`\\b${action}\\b`, 'iu');
  return command
    .split(/;|&&|\|\||\n/u)
    .some(
      (piece) => /\bxargs\b/u.test(piece) && /phaseproof\.mjs/iu.test(piece) && named.test(piece),
    );
};

const STARTED = '\u0000';

// Each start of the script with this action becomes one mark. In a part of the command the first
// mark that fits has every later word behind it, so each part is read once however often the
// script is named: a hook that takes too long lets the command through.
const isRunBy = (command: string, { action, sub, flag }: OwnerEntry): boolean => {
  const start = new RegExp(`phaseproof\\.mjs["']?\\s+(?:--\\s+)?${action}\\b`, 'giu');
  const fitting = new RegExp(`${STARTED}${sub ? `\\s*${sub}(?!\\S)` : ''}`, 'u');
  const parts = command
    .replaceAll(STARTED, '?')
    .replace(start, STARTED)
    .split(/[;|&\n]/u);
  return parts.some((part) => {
    const at = part.search(fitting);
    if (at === -1) return false;
    return (
      !flag ||
      part
        .slice(at + 1)
        .split(/\s+/u)
        .includes(flag)
    );
  });
};

export const ownerAction = (
  command: unknown,
  list: readonly OwnerEntry[] = [...OWNER_ONLY, ...ONLINE_ONLY],
): string | null => {
  const text = String(command ?? '');
  const found = list.find((entry) => arrivesByXargs(text, entry) || isRunBy(text, entry));
  return found ? label(found) : null;
};
