// Adding up c8's per-file summary for the source, and comparing it with the floor.
export const MEASURES = ['lines', 'branches'] as const;

type Measure = (typeof MEASURES)[number];
type Count = { readonly covered: number; readonly total: number };

export type Summary = Readonly<Record<string, Readonly<Record<Measure, Count>>>>;
export type Figures = Readonly<Record<Measure, number>>;

const percent = (counts: readonly Count[]): number => {
  const total = counts.reduce((sum, count) => sum + count.total, 0);
  const covered = counts.reduce((sum, count) => sum + count.covered, 0);
  return total === 0 ? 0 : Math.floor((covered / total) * 10000) / 100;
};

export type Source = { readonly file: string; readonly lines: number };

// A source file that no test loads is not in c8's summary. It counts with every line uncovered.
const unloaded = (lines: number): Summary[string] => ({
  lines: { covered: 0, total: lines },
  branches: { covered: 0, total: 1 },
});

// Both lists use absolute paths. The summary also holds tests and data tables, which do not count.
export const sourceFigures = (summary: Summary, sources: readonly Source[]): Figures => {
  const files = sources.map(({ file, lines }) => summary[file] ?? unloaded(lines));
  return {
    lines: percent(files.map((file) => file.lines)),
    branches: percent(files.map((file) => file.branches)),
  };
};

// Takes esbuild's output, which has no comments. A file of types, or one that only passes names
// on, leaves nothing to run and is in no source map.
export const hasOwnCode = (compiled: string): boolean =>
  compiled
    .replace(
      /\b(?:import|export)\b[\w$*{},\s]*?(?:\bfrom\s*)?["'][^"'\n]*["'](?:\s*with\s*\{[^}]*\})?;/g,
      '',
    )
    .replace(/\bexport\s*\{[\w$,\s]*\};/g, '')
    .trim() !== '';

export const belowFloor = (figures: Figures, floor: Figures): readonly string[] =>
  MEASURES.filter((measure) => figures[measure] < floor[measure]).map(
    (measure) => `${measure}: ${figures[measure]}% is below the floor of ${floor[measure]}%`,
  );
