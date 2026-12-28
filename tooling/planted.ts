// Bugs that planted-bugs.ts puts into a copy of the source, one at a time. `now` stands exactly once
// in the file; a test says so, so that a changed line is noticed in the pull request that changes it.
export type Bug = {
  readonly what: string;
  readonly file: string;
  readonly now: string;
  readonly planted: string;
  readonly tests: readonly string[];
};

const GATE: readonly Bug[] = [
  {
    what: 'code is open in a phase nobody approved',
    file: 'src/gate/io/closed.ts',
    now: "return { kind: 'not-approved', facts: { phase } };",
    planted: 'return null;',
    tests: ['gate-judge', 'cli'],
  },
  {
    what: 'a scope changed after the approval keeps code open',
    file: 'src/gate/io/closed.ts',
    now: 'if (scopeChanged(root, phase)) return staleScope(root, phase);',
    planted: '',
    tests: ['gate-judge', 'cli'],
  },
  {
    what: 'a locked test can be edited',
    file: 'src/gate/io/write.ts',
    now: "if (lock.state === 'locked') {",
    planted: "if (lock.state === 'locked' && root === '') {",
    tests: ['gate-judge', 'locked-tests'],
  },
  {
    what: "a file tool can write phaseproof's own records",
    file: 'src/gate/io/write.ts',
    now: 'isHandWritten(write)\n    ? ALLOW',
    planted: 'write\n    ? ALLOW',
    tests: ['gate-judge', 'cli'],
  },
  {
    what: 'the gate passes with a failing check',
    file: 'src/closing/io/gate.ts',
    now: 'if (!allPassed(results)) refuse(',
    planted: 'if (results.length < 0) refuse(',
    tests: ['closing', 'cli'],
  },
  {
    what: 'the gate passes code that changed after its review',
    file: 'src/closing/io/reviewed.ts',
    now: 'if (drift.changed.length) {',
    planted: 'if (drift.changed.length < 0) {',
    tests: ['first-review', 'closing'],
  },
];

const SHELL: readonly Bug[] = [
  {
    what: 'a command inside double quotes is not read',
    file: 'src/gate/shell/words.ts',
    now: 'mode.quote === QUOTE.none || mode.quote === QUOTE.double;',
    planted: 'mode.quote === QUOTE.none;',
    tests: ['gate-shell', 'gate-commands'],
  },
  {
    what: "a backslash inside $'...' stays in the word",
    file: 'src/gate/shell/words.ts',
    now: 'into.add(lexeme.slice(1) || lexeme);',
    planted: 'into.add(lexeme);',
    tests: ['gate-shell', 'gate-commands'],
  },
  {
    what: 'an indented end of a here-document is not seen',
    file: 'src/gate/shell/heredocs.ts',
    now: '(dash ? line.trim() : line) === delimiter',
    planted: 'line === delimiter',
    tests: ['gate-shell', 'gate-commands'],
  },
];

const REDACTION: readonly Bug[] = [
  {
    what: 'an authorization header in a log line is shown',
    file: 'src/kernel/redaction/redactor.ts',
    now: 'searched.replace(HEADER_LINE, `$1$2$3${HIDDEN}`)',
    planted: 'searched',
    tests: ['kernel-redaction', 'proof-hardening'],
  },
  {
    what: 'a secret after a user name in base64 is shown',
    file: 'src/kernel/redaction/variants.ts',
    now: '[0, 1, 2].flatMap(',
    planted: '[0].flatMap(',
    tests: ['kernel-redaction', 'proof-hardening'],
  },
  {
    what: 'a field the manifest names as secret is shown when its case differs',
    file: 'src/sim/scenarios/redact.ts',
    now: 'place.named.has(name.toLowerCase())',
    planted: 'place.named.has(name)',
    tests: ['sim-mocks'],
  },
];

export const BUGS: readonly Bug[] = [...GATE, ...SHELL, ...REDACTION];

export const testsFor = (bugs: readonly Bug[]): readonly string[] => [
  ...new Set(bugs.flatMap(({ tests }) => tests)),
];

export const timesIn = (text: string, part: string): number => text.split(part).length - 1;
