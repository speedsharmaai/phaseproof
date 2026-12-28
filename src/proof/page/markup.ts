// Page text. `markup` is the only thing that makes it, and it escapes every value put into it that
// is not page text already.
const MARKUP: unique symbol = Symbol('markup');

export type Markup = { readonly [MARKUP]: string };

const ESCAPES: ReadonlyMap<string, string> = new Map([
  ['&', '&amp;'],
  ['<', '&lt;'],
  ['>', '&gt;'],
  ['"', '&quot;'],
  ["'", '&#39;'],
]);

const isMarkup = (value: unknown): value is Markup =>
  typeof value === 'object' && value !== null && MARKUP in value;

export const htmlOf = (markup: Markup): string => markup[MARKUP];

const written = (value: unknown): string => {
  if (isMarkup(value)) return htmlOf(value);
  if (Array.isArray(value) && value.every(isMarkup)) return value.map(htmlOf).join('');
  return String(value ?? '').replace(/[&<>"']/g, (found) => ESCAPES.get(found) ?? found);
};

export const markup = (strings: TemplateStringsArray, ...values: readonly unknown[]): Markup => ({
  [MARKUP]: strings.reduce((page, piece, i) => `${page}${written(values[i - 1])}${piece}`),
});

export const lines = (parts: readonly Markup[]): readonly Markup[] =>
  parts.map((part, i) => markup`${i ? '\n' : ''}${part}`);
