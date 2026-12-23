// Takes the values of a list out of text. It works on text only: it cannot see inside a
// screenshot or a video.
import { indexValues, knownSpans, withCutOff, type Span } from './spans';
import { MIN_LENGTH, variants } from './variants';

export const HIDDEN = '<redacted>';
export const MAX_SECRETS = 2000;
export const MAX_NESTING = 100;

// A header written out in a log line, whose value is in no list.
const HEADER_LINE =
  /\b(authorization|proxy-authorization|x-api-key|x-auth-token|set-cookie|cookie)(["']?[ \t]{0,4}[:=][ \t]{0,4}["']?)((?:bearer|basic|token)[ \t]{1,4})?(?![ \t]|(?:bearer|basic|token)[ \t])([^\s"'<>,][^\r\n"'<>,]{5,})/gi;

const blank = (text: string, spans: readonly Span[]): string => {
  if (spans.length === 0) return text;
  const parts = spans.map(
    ([start], at) => `${text.slice(spans[at - 1]?.[1] ?? 0, start)}${HIDDEN}`,
  );
  return `${parts.join('')}${text.slice(spans.at(-1)?.[1])}`;
};

export type Redactor = {
  readonly text: (text: string) => string;
  // For the scenarios' own words, which nothing cut short on the way here.
  readonly whole: (text: string) => string;
  readonly deep: (value: unknown) => unknown;
  readonly count: number;
};

type Hidden = (spans: readonly Span[]) => void;

const hider = (secrets: readonly string[], services: readonly string[], hidden: Hidden) => {
  const usable = secrets.filter((secret) => secret.length >= MIN_LENGTH).slice(0, MAX_SECRETS);
  const index = indexValues(usable.flatMap(variants));
  const known = (text: string, isCut = true): string => {
    const found = knownSpans(text, index);
    const spans = isCut ? withCutOff(found, text, { secrets: usable, services }) : found;
    hidden(spans);
    return blank(text, spans);
  };
  const clean = (text: string, isCut: boolean): string => {
    const searched = known(text, isCut);
    hidden(
      Array.from(searched.matchAll(HEADER_LINE), ({ index, 0: line }) => [
        index,
        index + line.length,
      ]),
    );
    return searched.replace(HEADER_LINE, `$1$2$3${HIDDEN}`);
  };
  return { known, clean };
};

type Hider = ReturnType<typeof hider>;

const cleanValue = ({ known, clean }: Hider, item: unknown): unknown => {
  if (typeof item === 'string') return clean(item, true);
  if (typeof item !== 'number') return item;
  const written = String(item);
  return written.length >= MIN_LENGTH && known(written) !== written ? HIDDEN : item;
};

const deepClean = (hide: Hider, value: unknown, depth: number): unknown => {
  if (value === null || typeof value !== 'object') return cleanValue(hide, value);
  if (depth > MAX_NESTING) return '<too deep>';
  if (Array.isArray(value)) return value.map((entry) => deepClean(hide, entry, depth + 1));
  const entries = Object.entries(value);
  return Object.fromEntries(
    entries.map(([key, entry]) => [hide.known(key), deepClean(hide, entry, depth + 1)]),
  );
};

export const makeRedactor = (
  secrets: readonly string[],
  services: readonly string[] = [],
): Redactor => {
  // One entry for each stretch that was hidden: where it was, never what it held.
  const stretches: Span[] = [];
  const hide = hider(secrets, services, (spans) => {
    for (const span of spans) stretches.push(span);
  });
  return {
    text: (text) => hide.clean(text, true),
    whole: (text) => hide.clean(text, false),
    deep: (value) => deepClean(hide, value, 0),
    get count() {
      return stretches.length;
    },
  };
};
