export const toLf = (text: string): string => text.replace(/\r\n/g, '\n');

export const endWithNewline = (text: string): string =>
  text && !text.endsWith('\n') ? `${text}\n` : text;
