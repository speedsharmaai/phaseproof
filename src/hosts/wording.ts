// The words for every refusal, the same on each tool but for how it names its own commands.
import { ownerSkill, type ClosedFacts, type Refusal, type RefusalFacts } from '../gate';
import { CLOSED_WORDS } from './closed-words';
import { phrase } from './codex';

type Words<Facts> = {
  readonly [Kind in keyof Facts]: (facts: Facts[Kind], host: string) => string;
};

type CallFacts = Omit<RefusalFacts, keyof ClosedFacts>;

const unreadable = ({ tool }: RefusalFacts['unreadable'], host: string): string =>
  host !== 'codex' && host !== 'claude'
    ? `the path of this ${tool} call could not be read, so it is refused, open or closed. A write whose path cannot be read could be to a file phaseproof guards.`
    : 'this patch names no file path that can be read, so it is refused. Write it in the plain apply_patch form: "*** Add File: path", "*** Update File: path" (with an optional "*** Move to: path") or "*** Delete File: path".';

const ownerCommand = ({ action }: RefusalFacts['owner-command'], host: string): string => {
  const how =
    host === 'claude' ? ownerSkill(action) : `\`phaseproof ${action}\` in their own terminal`;
  return `${action} belongs to the owner. Ask them to run ${how}.`;
};

const outsideTouches = ({ path, phase, isQuick }: RefusalFacts['outside-touches']): string => {
  const next = isQuick
    ? `runs /phaseproof:approve ${phase} --quick again`
    : `gets the docs reviewed again, then runs /phaseproof:approve ${phase}`;
  return `${path} is not covered by the **Touches:** line in the scope of phase ${phase}, so it is not changed. If this file depends on the change, or the change cannot work without it, stop and tell the owner, who adds it to scope.md and ${next}.`;
};

const CALL_WORDS: Words<CallFacts> = {
  'outside-touches': outsideTouches,
  'record-command': () =>
    'gate, approval, check and state records belong to the phaseproof script: a command that names them is refused, even one that only reads. Use the Read tool to look at them.',
  'reviews-command': () =>
    'every file in .phaseproof/reviews/ belongs to the phaseproof script here: a command that names that folder is refused. `phaseproof review` prints the verdict and the blockers.',
  'online-command': ({ typed }) =>
    `${typed} belongs to the owner: it sends real requests with real keys. Ask them to type \`phaseproof ${typed}\` in their own terminal.`,
  'owner-command': ownerCommand,
  'too-long': () =>
    'judging this call took too long, so it is refused. Make the command or the patch smaller. If it is an ordinary one, the owner runs /phaseproof:doctor.',
  unreadable,
  'record-file': ({ path }) => `${path} is written by the phaseproof script, not by hand.`,
  'hook-config': ({ path }) =>
    `${path} holds the hook phaseproof installed. The owner changes it with phaseproof uninstall and install, not the agent.`,
  'locked-test': ({ path, phase }) =>
    `${path} is a locked test of phase ${phase}: it was approved with the scope and stays as it is. If it is wrong, stop and tell the owner; they edit it themselves and approve again.`,
  'signed-file': ({ path, phase }) =>
    `${path} is signed with phase ${phase}, which needs proof: the simulation was approved with the scope and stays as it is. If it is wrong, stop and tell the owner; they approve again after the change.`,
};

const WORDS: Words<RefusalFacts> = { ...CLOSED_WORDS, ...CALL_WORDS };

export const sentence = <Kind extends keyof RefusalFacts>(
  { kind, facts }: Refusal<Kind>,
  host = 'claude',
): string => WORDS[kind](facts, host);

// The refusal as the tool's user reads it.
export const reasonFor = (refusal: Refusal, host: string): string => {
  const reason = `phaseproof: ${sentence(refusal, host)}`;
  return host === 'claude' ? reason : phrase(reason);
};
