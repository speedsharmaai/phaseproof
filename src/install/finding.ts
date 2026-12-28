export type Finding = { readonly level: 'ok' | 'warn' | 'FAIL'; readonly text: string };

export const ok = (text: string): Finding => ({ level: 'ok', text });
export const warn = (text: string): Finding => ({ level: 'warn', text });
export const fail = (text: string): Finding => ({ level: 'FAIL', text });

// What every check of `doctor` is given; the checks of a phase are given the phase too.
export type Setup = {
  readonly root: string;
  readonly node: unknown;
  readonly pluginRoot: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly inGit: boolean;
};
export type Tracked = Setup & { readonly phase: string };
