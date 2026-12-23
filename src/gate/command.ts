// What a shell command may not do, whether code is open or closed.
import { ownerAction } from './owner';
import { ALLOW, refuse, type Verdict } from './refusal';
import { ownerWord } from './shell/owner-word';

const PROTECTED_IN_BASH =
  /\.phaseproof[. ]*[\\/]+(gates|approvals|runs|blocks|proof\b|state\.json|reviews[\\/]+phase-\d+-[a-z]+\.[^.\s]+\.)|roles-applied\.jsonl|outside-reviews\.jsonl|phasep~\d+[\\/]+(gates|approvals|runs|blocks|proof|state\.json)\b/iu;
const CLOSED_REVIEWS_IN_BASH = /\.phaseproof[. ]*[\\/]+reviews\b/iu;

// The owner is told the whole line to type, though only `--online` may have been recognised.
const onlineCommand = (command: string, owner: string): string => {
  if (owner.startsWith('sim ')) return owner;
  const isUp = /\bup\b/.test(command) && !/\brun\b/.test(command);
  return isUp ? 'sim up --online' : 'sim run --online';
};

const ownerVerdict = (command: string): Verdict => {
  const owner = ownerAction(command) ?? ownerWord(command);
  if (!owner) return ALLOW;
  if (!/online/.test(owner)) return refuse({ kind: 'owner-command', facts: { action: owner } });
  const typed = onlineCommand(command, owner);
  return refuse({ kind: 'online-command', facts: { typed } });
};

export const judgeCommand = (host: string, command: unknown): Verdict => {
  const text = String(command);
  if (PROTECTED_IN_BASH.test(text)) return refuse({ kind: 'record-command', facts: {} });
  if (host !== 'claude' && CLOSED_REVIEWS_IN_BASH.test(text)) {
    return refuse({ kind: 'reviews-command', facts: {} });
  }
  return ownerVerdict(text);
};
