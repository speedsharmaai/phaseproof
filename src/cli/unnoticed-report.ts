// What `unnoticed` found, in the order a reviewer reads it.
import { printable } from '../kernel';
import type { Look, Result, SourceFile, Steps } from '../unnoticed';
import type { UnnoticedAsked } from './unnoticed-args';
import { entryOf } from './unnoticed-entries';

export type Warned = { readonly option: '--test' | '--then'; readonly steps: Steps };

export type Findings = {
  readonly look: Look;
  readonly files: readonly SourceFile[];
  readonly deleted: number;
  readonly notLooked: number;
  readonly hasUncheckedTypes: boolean;
  // What the change is compared with, in words.
  readonly since: string;
  // The top the paths start at, when the command was run from a folder below it.
  readonly startsAt: string | null;
  readonly asked: UnnoticedAsked;
  readonly warned: readonly Warned[];
};

const counted = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;

const leftOutLines = ({ files, deleted, notLooked }: Findings): readonly string[] => {
  const leftOut = files.reduce((sum, file) => sum + file.leftOut.length, 0);
  const were = (count: number): string => (count === 1 ? 'was' : 'were');
  return [
    leftOut &&
      `${counted(leftOut, 'change')} left out: ${leftOut === 1 ? 'it only changes imports, or brings' : 'they only change imports, or bring'} back code that nothing uses.`,
    deleted && `${counted(deleted, 'deleted file')} ${were(deleted)} not tried.`,
    notLooked &&
      `${counted(notLooked, 'changed file')} not looked at: only JavaScript and TypeScript are tried.`,
  ].filter((line) => typeof line === 'string');
};

const startLines = ({ startsAt }: Findings): readonly string[] =>
  startsAt === null ? [] : [`Paths start at ${printable(startsAt)}, not at the folder you are in.`];

const nothingToTry = (findings: Findings): string =>
  [
    `Nothing to try. What changed since ${findings.since} is comments, types, tests, docs, generated or deleted files, other languages, or changes without an effect.`,
    ...leftOutLines(findings),
  ].join('\n');

const headline = ({ look }: Findings): readonly string[] => {
  if (look.isOverBeforeAny) {
    return [
      'The time limit was over before any part was tried. Name a quicker command with --test, or give it more --minutes.',
    ];
  }
  if (look.nothingNoticed === null) return [];
  if (look.nothingNoticed === 'any') return ['No test notices any of this change.'];
  const count = look.notLoaded.length;
  const notLoaded = count
    ? ` ${counted(count, 'changed file')} ${count === 1 ? 'is' : 'are'} not loaded.`
    : '';
  return [`No test notices the changes in the files the tests read.${notLoaded}`];
};

const SECTIONS: readonly (readonly [result: Result, heading: string, what: string])[] = [
  ['unnoticed', 'UNNOTICED', 'The tests still pass without these. Read them first.'],
  [
    'not-loaded',
    'NOT LOADED',
    'The tests pass even with the whole file broken on purpose, so they never read it.',
  ],
  ['inconclusive', 'INCONCLUSIVE', 'These say nothing about the tests. Check them yourself.'],
  [
    'not-tried',
    'NOT TRIED',
    'The time limit came first. Run again with more --minutes or a quicker --test.',
  ],
];

const notLoadedHints = ({ look, asked }: Findings): readonly string[] =>
  [
    asked.test !== null &&
      'These are the files your --test command does not read. The full tests may read them.',
    asked.setup === null &&
      'In a workspace, node_modules can link back to your own project, and then the copy is not read: name your install command with --setup "<cmd>".',
    look.suggestsNoWatchman &&
      'The output names watchman, which can leave the tests without their files: add --no-watchman to the test command.',
  ].flatMap((line) => (line === false ? [] : [`  ${line}`]));

const sections = (findings: Findings): readonly string[] =>
  SECTIONS.flatMap(([result, heading, what]) => {
    const found = findings.look.tried.filter(({ answer }) => answer.result === result);
    if (found.length === 0) return [];
    const hints = result === 'not-loaded' ? notLoadedHints(findings) : [];
    return ['', `${heading} (${found.length}): ${what}`, ...hints, ...found.map(entryOf)];
  });

const countOf = ({ look }: Findings, result: Result): number =>
  look.tried.filter(({ answer }) => answer.result === result).length;

const countLine = (findings: Findings): string =>
  (['noticed', 'unnoticed', 'inconclusive', 'not-loaded', 'not-tried'] as const)
    .map((result) => `${countOf(findings, result)} ${result.replace('-', ' ')}`)
    .join(', ');

const secondLines = ({ look: { second } }: Findings): readonly string[] => {
  if (second.state === 'skipped-time') {
    return ['The second look was skipped: the time limit was already over.'];
  }
  if (second.state !== 'failed') return [];
  const why =
    second.reason === 'tests-late'
      ? 'did not finish within 10 minutes'
      : 'failed before anything was undone';
  return [`The second look failed, so the first answers stand: the --then command ${why}.`];
};

const warningLines = ({ warned, asked }: Findings): readonly string[] =>
  warned.flatMap(({ option, steps: { checkers, unreadable } }) => {
    const from = option === '--test' && asked.test === null ? 'npm test' : `the ${option} command`;
    const named = unreadable.map((step) => `"${printable(step)}"`).join(' and ');
    return [
      checkers.length > 0 &&
        `${from} also runs ${checkers.join(', ')}, which can fail on an undone part and make it look noticed. Name the tests alone with ${option}.`,
      named !== '' &&
        `phaseproof cannot read the failures of ${named} (in ${from}), so a broken import may count as noticed.`,
    ].filter((line) => typeof line === 'string');
  });

const noteLines = (findings: Findings): readonly string[] => {
  const { look, asked, hasUncheckedTypes } = findings;
  const hasUnnoticed = countOf(findings, 'unnoticed') > 0;
  return [
    ...secondLines(findings),
    hasUnnoticed &&
      asked.test !== null &&
      asked.then === null &&
      'A quick --test leaves tests out. Add --then "<your full test command>" to try the unnoticed parts again.',
    ...warningLines(findings),
    hasUnnoticed &&
      hasUncheckedTypes &&
      "Some unnoticed parts may change only types: neither the project's TypeScript nor Node could tell here.",
    look.hasSkippedTests &&
      'The tests report skipped tests. A change that only a skipped test checks looks unnoticed.',
    '"Noticed" means a test failed, not that the test is good or the change is right. A refactor that keeps behaviour shows up as unnoticed.',
  ].filter((line) => typeof line === 'string');
};

export const unnoticedReport = (findings: Findings): string => {
  if (findings.files.every(({ parts }) => parts.length === 0)) return nothingToTry(findings);
  return [
    ...headline(findings),
    `Compared with ${findings.since}.`,
    ...startLines(findings),
    ...sections(findings),
    '',
    countLine(findings),
    ...leftOutLines(findings),
    '',
    ...noteLines(findings),
  ].join('\n');
};
