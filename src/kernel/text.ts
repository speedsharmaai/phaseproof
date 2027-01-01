export const toLf = (text: string): string => text.replace(/\r\n/g, '\n');

export const endWithNewline = (text: string): string =>
  text && !text.endsWith('\n') ? `${text}\n` : text;

const UNSAFE = /[\p{Cc}\p{Bidi_Control}\u2028\u2029]/gu;

// A name someone else chose, before it is printed: nothing in it can drive the terminal, start a
// line of its own or turn the reading order round.
export const printable = (text: string): string =>
  text.replace(UNSAFE, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
