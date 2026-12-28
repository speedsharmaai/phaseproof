// The lines that switch a test off, or every other test off, in each language.
import { isTestFile } from './test-files';

const LANGUAGES = [
  [/\.(c|m)?[jt]sx?$/, 'js'],
  [/\.py$/, 'py'],
  [/\.go$/, 'go'],
  [/\.rb$/, 'rb'],
  [/\.rs$/, 'rs'],
  [/\.(java|kt)$/, 'jvm'],
  [/\.cs$/, 'cs'],
  [/\.swift$/, 'swift'],
] as const;

type Language = (typeof LANGUAGES)[number][1];

// A line can be a megabyte long, so no pattern may start over from every bracket or "@Test(".
const SKIPS: Readonly<Record<Language, readonly RegExp[]>> = {
  js: [
    /\b(it|test|describe|context|suite|bench)(\.concurrent)?\.(skip|only|todo|fixme|skipIf|runIf)\b/,
    /(?<![\w.$])(xit|xdescribe|xtest|xcontext|fit|fdescribe|fcontext)\s*\(/,
    /\{[^{}]*\b(skip|only|todo)\s*:\s*(true|['"`])/,
    /\b(t|this|ctx|context)\.skip\s*\(/,
  ],
  py: [
    /\bpytest\.mark\.(skip|skipif|xfail)\b/,
    /\.skipTest\s*\(/,
    /@(unittest\.)?(skip(If|Unless)?|expectedFailure)\b/,
    /\bpytest\.skip\s*\(/,
    /\bSkipTest\s*\(/,
  ],
  go: [/\b(t|b|f|tb)\.Skip(Now|f)?\s*\(/],
  rb: [
    /^\s*(xit|xspecify|xexample|xdescribe|xcontext|fit|fdescribe|fcontext|fspecify)\b\s*[('"]/,
    /^\s*(skip|pending)\b(\s*[('"]|\s*$)/,
    /\b(skip|pending|focus)\s*:\s*(true|['"])/,
    /(^|[\s,(]):focus\b/,
  ],
  rs: [/#\[ignore\b/],
  jvm: [/@(Disabled\w*|Ignore)\b/, /@Test\s*\([^)@]*(?:@(?!Test\s*\()[^)@]*)*enabled\s*=\s*false/],
  cs: [/\[\s*(Ignore|Explicit)\b/, /\bSkip\s*=\s*"/],
  swift: [/\bXCTSkip\w*\s*\(/, /@Test\s*\([^)@]*(?:@(?!Test\s*\()[^)@]*)*\.disabled/],
};

const languageOf = (path: string): Language | null =>
  LANGUAGES.find(([pattern]) => pattern.test(path))?.[1] ?? null;

export const isSkipLine = (path: string, line: string): boolean => {
  const language = languageOf(path);
  return language !== null && SKIPS[language].some((pattern) => pattern.test(line));
};

// Rust keeps its tests beside the code, so every Rust file is read.
export const isWatched = (path: string): boolean => isTestFile(path) || languageOf(path) === 'rs';
