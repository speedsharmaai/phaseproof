// How a value that came from the project is shown. Words and enums phaseproof sets itself never go
// through it.
export type Hide = {
  readonly text: (value: unknown) => unknown;
  // For the scenarios' own words, which nothing cut short on the way here.
  readonly whole: (value: unknown) => unknown;
  readonly deep: (value: unknown) => unknown;
};

const asIs = (value: unknown): unknown => value;

export const AS_IS: Hide = { text: asIs, whole: asIs, deep: asIs };
