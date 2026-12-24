// What a command did to code that is closed.
export type Changes = {
  readonly changed: readonly string[];
  readonly committed: readonly string[];
  // Taken from the stored record, so a damaged one can put something else than a path here.
  readonly discarded?: readonly unknown[];
  // Changed files that held work of the owner's that was not committed.
  readonly overwritten?: readonly string[];
};
