// What a reviewer's reply says. Anything that leaves a doubt is not a pass.
const VERDICT = /^\s*VERDICT:\s*(PASS|FAIL)\w*/i;
// The line that shows both, copied out of the instructions.
const TEMPLATE = /^\s*VERDICT:\s*PASS\s*\|\s*FAIL\s*$/i;
const BLOCKER = /^\s*(?:[-*+]|\d+[.)])\s*\[blocker\]/i;

export type Verdict = {
  readonly pass: boolean;
  readonly reason: string;
  readonly blockers: readonly string[];
};

const plain = (line: string): string => line.replace(/\*\*|__|`/g, '');

const reasonOf = (verdicts: readonly string[], blockers: number): string => {
  if (!verdicts.length) return 'no VERDICT line';
  if (verdicts.includes('FAIL')) return 'verdict is FAIL';
  return blockers ? `PASS with ${blockers} open blocker(s)` : 'pass';
};

export const parseVerdict = (text: unknown): Verdict => {
  if (typeof text !== 'string' || !text.trim()) {
    return { pass: false, reason: 'no review report', blockers: [] };
  }
  const lines = text.split(/\r?\n/);
  const blockers = lines.filter((line) => BLOCKER.test(plain(line)));
  const verdicts = lines
    .map(plain)
    .filter((line) => !TEMPLATE.test(line))
    .flatMap((line) => VERDICT.exec(line)?.[1]?.toUpperCase() ?? []);
  const reason = reasonOf(verdicts, blockers.length);
  return { pass: reason === 'pass', reason, blockers };
};

export type Outcome = Verdict & { readonly verdict: 'PASS' | 'FAIL' | 'NONE' };

const outcomeOf = ({ pass, reason }: Verdict): Outcome['verdict'] => {
  if (pass) return 'PASS';
  return /^no (VERDICT line|review report)/.test(reason) ? 'NONE' : 'FAIL';
};

// The verdict of a saved outside review. Its first line is the header the script wrote.
export const verdictOf = (file: unknown): Outcome => {
  const reply = typeof file === 'string' ? file.slice(file.indexOf('\n') + 1) : '';
  const verdict = parseVerdict(reply);
  return { ...verdict, verdict: outcomeOf(verdict) };
};
