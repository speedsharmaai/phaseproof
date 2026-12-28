// What a command leaves for the entry to print, and the code to end with. Nothing but a long run's
// progress is printed before the command returns.
export type Outcome = { readonly out?: string; readonly err?: string; readonly code: number };

export const DONE: Outcome = { code: 0 };

export const printed = (out: string): Outcome => ({ out, code: 0 });

export const message = (reason: string): string => `phaseproof: ${reason}`;

// For a command that shows what it found and then refuses.
export const printedAndRefused = (out: string, reason: string): Outcome => ({
  out,
  err: message(reason),
  code: 1,
});
