// The table of phases and their reviews that `report` prints.
import type { Entry } from './history';

export type Phase = {
  readonly phase: string;
  readonly name: string;
  readonly status: string;
  // What the gate recorded, when it has passed.
  readonly gateWarnings: number | null;
};

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

const failedIn = (entries: readonly Entry[]): number =>
  entries.filter((entry) => entry.verdict === 'FAIL').length;

const blockersIn = (entries: readonly Entry[]): number =>
  entries.reduce((total, entry) => total + entry.blockers, 0);

const reviewed = (code: readonly Entry[]): string =>
  code.length
    ? `${plural(code.length, 'review')}, ${failedIn(code)} failed, ${plural(blockersIn(code), 'blocker finding')}`
    : '-';

const row = ({ phase, name, status, gateWarnings }: Phase, history: readonly Entry[]): string => {
  const code = history.filter((entry) => entry.phase === phase && entry.kind === 'code');
  const named = (name || '-').slice(0, 24).padEnd(25);
  const gate = gateWarnings === null ? '' : `; ${plural(gateWarnings, 'gate warning')}`;
  return `${phase.padEnd(6)} ${named} ${status.padEnd(12)} ${reviewed(code)}${gate}`;
};

const note = (history: readonly Entry[]): readonly string[] => {
  if (!history.length) {
    return [
      'Review history is recorded from phaseproof 0.7 on, each time a review is saved with the Write or Edit tool.',
    ];
  }
  const failed = failedIn(history);
  if (!failed) return [];
  return [
    `${plural(failed, 'review')} failed before a gate, so that work was fixed before it closed. A blocker still open across rounds counts once per round.`,
  ];
};

export const reportText = (phases: readonly Phase[], history: readonly Entry[]): string => {
  const closed = phases.filter((phase) => phase.gateWarnings !== null).length;
  const warnings = phases.reduce((total, phase) => total + (phase.gateWarnings ?? 0), 0);
  const totals = `${plural(closed, 'phase')} closed. ${plural(history.length, 'review')} recorded (docs, design and code), ${failedIn(history)} failed, ${plural(blockersIn(history), 'blocker finding')} across them, ${plural(warnings, 'gate warning')}.`;
  return [
    'phaseproof report',
    '',
    `${'phase'.padEnd(6)} ${'name'.padEnd(25)} ${'status'.padEnd(12)} code reviews`,
    ...phases.map((phase) => row(phase, history)),
    '',
    totals,
    ...note(history),
  ].join('\n');
};
