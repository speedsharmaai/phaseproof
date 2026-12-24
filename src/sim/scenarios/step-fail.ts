// Why a step failed, and how much of what it saw is shown.
export const MAX_BODY = 256 * 1024;
export const NODE_22 = 'this step needs Node 22, which has WebSocket built in';

export class StepFail extends Error {
  declare readonly why: string;

  constructor(why: string, message: string) {
    super(message);
    Object.assign(this, { why });
  }
}

export type Hide = ((text: string) => string) | undefined;

// Secrets are hidden before a text is cut: half a secret is not recognised later.
export const cutTo = (hide: Hide, text: string, max: number): string =>
  text.length > max ? (hide?.(text) ?? text).slice(0, max) : text;

const lastOf = (text: string): string => String(text.trim().split('\n').pop());

export const lastLine = (hide: Hide, error: string, max = 200): string => {
  const line = lastOf(error);
  return line.length > max ? cutTo(hide, lastOf(hide?.(error) ?? error), max) : line;
};
