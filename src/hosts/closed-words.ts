// Why code is closed, in words. Claude Code's skills are named; the other tools' answers rephrase
// them.
import type { ClosedFacts } from '../gate';

type Words<Facts> = { readonly [Kind in keyof Facts]: (facts: Facts[Kind]) => string };

const listOf = (files: readonly string[]): string => {
  const more = files.length > 5 ? ` and ${files.length - 5} more` : '';
  return `${files.slice(0, 5).join(', ')}${more}`;
};

const whatChanged = ({ phase, lockedTests, simFiles }: ClosedFacts['scope-changed']): string => {
  if (lockedTests.length) {
    return `locked test ${lockedTests.join(', ')} changed after phase ${phase} was approved. If that was not meant to happen, stop and ask the owner to restore it.`;
  }
  if (simFiles.length) {
    return `${listOf(simFiles)} under sim/ changed after phase ${phase} was approved with proof required.`;
  }
  return `phase ${phase} scope changed after it was approved.`;
};

const scopeChanged = (facts: ClosedFacts['scope-changed']): string => {
  const { phase, isQuick } = facts;
  const next = isQuick
    ? `The owner runs /phaseproof:approve ${phase} --quick again, or reviews the docs first for a full approval.`
    : `Get the docs reviewed again, then the owner runs /phaseproof:approve ${phase}.`;
  return `${whatChanged(facts)} ${next}`;
};

export const CLOSED_WORDS: Words<ClosedFacts> = {
  'no-phase': () =>
    '.phaseproof/state.json cannot be read or has no valid phase number. Run /phaseproof:doctor.',
  'not-approved': ({ phase }) =>
    `phase ${phase} is not approved, so code stays closed. Finish and review the phase docs, then the owner runs /phaseproof:approve ${phase}.`,
  'approval-damaged': ({ phase }) =>
    `.phaseproof/approvals/phase-${phase}.json cannot be read, so code stays closed. The owner puts the file back as it was, or runs /phaseproof:approve ${phase} again, and then only later changes are compared.`,
  blocked: ({ phase }) =>
    `phase ${phase} is blocked after two failed code reviews. The owner decides: fix the scope and re-review it, or run /phaseproof:approve ${phase} to give the builder another round.`,
  'scope-changed': scopeChanged,
  'config-changed': ({ phase, what }) =>
    `the ${what} in .phaseproof/config.json changed after phase ${phase} was approved. The owner looks at the change and runs /phaseproof:approve ${phase} again.`,
  'gate-passed': ({ phase }) =>
    `phase ${phase} already passed its gate. Plan the next phase and get it approved before more code.`,
};
