// The arguments of `unnoticed`.
export const UNNOTICED_USAGE = `usage: phaseproof unnoticed [base] [--test "<cmd>"] [--then "<cmd>"] [--setup "<cmd>"] [--minutes <n>]
  --test     the command to run; without it "npm test"
  --then     a slower command for a second look at what is still unnoticed
  --setup    run once in the copy first; node_modules is not brought over then, so it has to install too
  --minutes  the time limit, 10 without it`;

const OPTIONS: ReadonlySet<string> = new Set(['--test', '--then', '--setup', '--minutes']);
const DEFAULT_MINUTES = 10;

export type UnnoticedAsked = {
  readonly base: string | null;
  readonly test: string | null;
  readonly then: string | null;
  readonly setup: string | null;
  readonly minutes: number;
};

export type Parsed =
  | { readonly ok: true; readonly asked: UnnoticedAsked }
  | { readonly ok: false; readonly problem: string };

const bad = (problem: string): Parsed => ({ ok: false, problem });

const problemIn = (
  bases: readonly string[],
  values: ReadonlyMap<string, string>,
): string | null => {
  const blank = [...values].find(([, value]) => value.trim() === '' || value.startsWith('--'));
  if (blank) return `${blank[0]} needs a value after it`;
  const minutes = Number(values.get('--minutes') ?? DEFAULT_MINUTES);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return '--minutes takes a number above 0, such as --minutes 20';
  }
  return bases.length > 1 ? 'only one base can be given' : null;
};

const askedFrom = (bases: readonly string[], values: ReadonlyMap<string, string>): Parsed => {
  const problem = problemIn(bases, values);
  if (problem !== null) return bad(problem);
  const [base = null] = bases;
  const [test = null, then = null, setup = null] = ['--test', '--then', '--setup'].map(
    (name) => values.get(name) ?? null,
  );
  const minutes = Number(values.get('--minutes') ?? DEFAULT_MINUTES);
  return { ok: true, asked: { base, test, then, setup, minutes } };
};

// Nothing that starts with "-" is ever handed to git as a base.
export const unnoticedArgs = (args: readonly string[]): Parsed => {
  const bases: string[] = [];
  const values = new Map<string, string>();
  const waiting: string[] = [];
  for (const arg of args) {
    const option = waiting.pop();
    if (option !== undefined) values.set(option, arg);
    else if (!arg.startsWith('-')) bases.push(arg);
    else if (!OPTIONS.has(arg)) return bad(`there is no option "${arg}"`);
    else if (values.has(arg)) return bad(`${arg} is given twice`);
    else waiting.push(arg);
  }
  const [unfilled] = waiting;
  return unfilled === undefined
    ? askedFrom(bases, values)
    : bad(`${unfilled} needs a value after it`);
};
