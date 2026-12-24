// What stands on one line: a key with what follows it, or a whole value.
import type { Anchors } from './anchors';
import { readFlow } from './flow';
import { bad, type Node } from './node';
import { unquote } from './quoted';

export type KeyText = { readonly key: string; readonly isQuoted: boolean; readonly rest: string };

export const looksLikeKey = (text: string): boolean =>
  /^(?:"[^"]*"|'[^']*'|[^\s'"[{][^:]*?):(?:\s|$)/.test(text);

export const splitKey = (text: string, line: number): KeyText => {
  const colon = text.search(/:(\s|$)/);
  if (colon < 0) bad(line, 'expected "key: value"');
  const written = text.slice(0, colon).trim();
  const isQuoted = /^["']/.test(written);
  if (!isQuoted && (/^[?[{&*!|>%@`]/.test(written) || /["']/.test(written))) {
    bad(line, 'a key this reader does not understand');
  }
  const key = isQuoted ? unquote(written, line) : written;
  return { key, isQuoted, rest: text.slice(colon + 1).trim() };
};

export const readInline = (text: string, line: number, anchors: Anchors): Node => {
  if (/^["']/.test(text)) return { line, scalar: unquote(text, line) };
  if (/^[[{]/.test(text)) return readFlow(text, line, anchors);
  if (/^[&*!%@`]/.test(text)) {
    bad(line, 'a tag, or an anchor or alias in a place this reader does not read');
  }
  if (/:(\s|$)/.test(text)) bad(line, 'a value with ": " in it');
  return { line, scalar: text };
};
