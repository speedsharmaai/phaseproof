// The words of `phaseproof proof`.
import { ReportRefusal } from './refusal';

export const USAGE =
  'usage: phaseproof proof [--no-run] [--zip] [--single-file] [--out <folder>] [--before-image <service>=<image>]...';

export type ProofArgs = {
  readonly run: boolean;
  readonly zip: boolean;
  readonly single: boolean;
  readonly out: string | null;
  readonly before: readonly string[];
};

type Option =
  | { readonly flag: '--no-run' | '--zip' | '--single-file' }
  | { readonly flag: '--out' | '--before-image'; readonly value: string };

const usage = (): never => {
  throw new ReportRefusal(USAGE);
};

type Valued = '--out' | '--before-image';

// Takes the word after the option from the words still to read.
const valueOf = (flag: Valued, rest: Iterator<string, unknown>): Option => {
  const next = rest.next();
  const value = next.done ? '' : next.value;
  if (!value || (flag === '--out' && value.startsWith('--'))) return usage();
  return { flag, value };
};

const optionOf = (word: string, rest: Iterator<string, unknown>): Option => {
  if (word === '--no-run' || word === '--zip' || word === '--single-file') return { flag: word };
  return word === '--out' || word === '--before-image' ? valueOf(word, rest) : usage();
};

const optionsOf = (args: readonly string[]): readonly Option[] => {
  const rest = args.values();
  const found: Option[] = [];
  for (const word of rest) found.push(optionOf(word, rest));
  return found;
};

export const parseProofArgs = (args: readonly string[]): ProofArgs => {
  const options = optionsOf(args);
  const has = (flag: Option['flag']): boolean => options.some((option) => option.flag === flag);
  const outs = options.flatMap((option) => (option.flag === '--out' ? [option.value] : []));
  if (outs.length > 1) return usage();
  const before = options.flatMap((option) =>
    option.flag === '--before-image' ? [option.flag, option.value] : [],
  );
  const run = !has('--no-run');
  if (!run && before.length) {
    throw new ReportRefusal('--no-run starts nothing, so it takes no --before-image');
  }
  return { run, zip: has('--zip'), single: has('--single-file'), out: outs[0] ?? null, before };
};
