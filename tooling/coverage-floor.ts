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

// Keys of the summary are absolute paths. The bundles also carry tests and data tables, which do
// not count.
export const sourceFigures = (summary: Summary, sourceFolder: string): Figures => {
  const files = Object.entries(summary)
    .filter(([file]) => file.startsWith(sourceFolder) && !file.endsWith('.json'))
    .map(([, measures]) => measures);
  return {
    lines: percent(files.map((file) => file.lines)),
    branches: percent(files.map((file) => file.branches)),
  };
};

export const belowFloor = (figures: Figures, floor: Figures): readonly string[] =>
  MEASURES.filter((measure) => figures[measure] < floor[measure]).map(
    (measure) => `${measure}: ${figures[measure]}% is below the floor of ${floor[measure]}%`,
  );
