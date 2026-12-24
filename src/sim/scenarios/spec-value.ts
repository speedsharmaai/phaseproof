// One value of an OpenAPI file written as YAML: a plain or quoted word.
import { parseJson } from '../../kernel';

export class SpecError extends Error {}

const quoted = (text: string): unknown => {
  if (text.length < 2 || !text.endsWith(text.charAt(0))) {
    throw new SpecError(`a quote that is never closed: ${text}`);
  }
  if (text.startsWith('"')) return parseJson(text.replace(/\\(?!["\\/bfnrtu])/g, '\\\\'));
  return text.slice(1, -1).replaceAll("''", "'");
};

const WORDS: ReadonlyMap<string, unknown> = new Map([
  ['true', true],
  ['false', false],
  ['null', null],
  ['~', null],
  ['', null],
]);

export const scalar = (raw: string): unknown => {
  const text = raw.trim();
  if (/^["']/.test(text)) return quoted(text);
  if (/^[|>&*!%@`]/.test(text)) {
    throw new SpecError('block text, anchors and tags are not read; give the spec as JSON');
  }
  if (WORDS.has(text)) return WORDS.get(text);
  return /^-?\d+(?:\.\d+)?$/.test(text) ? Number(text) : text;
};
