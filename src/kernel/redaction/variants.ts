import { readOrDefault } from '../results';

export const MIN_LENGTH = 6;

const ESCAPED_SETS = [/[&<>']/g, /[\u0080-\uffff]/g, /[&<>'\u007f-\uffff]/g];

const hexEscaped = (text: string, set: RegExp, isUpper: boolean): string =>
  text.replace(set, (char) => {
    const hex = char.charCodeAt(0).toString(16).padStart(4, '0');
    return `\\u${isUpper ? hex.toUpperCase() : hex}`;
  });

// JSON may write any character as \uXXXX: Go does it for & < >, Python for everything outside
// ASCII. Some writers put a double quote as \u0022 where JSON.stringify puts \".
const unicodeForms = (json: string): readonly string[] =>
  [...new Set([json, json.replaceAll('\\"', '\\u0022')])].flatMap((text) => [
    text,
    ...ESCAPED_SETS.flatMap((set) => [false, true].map((upper) => hexEscaped(text, set, upper))),
  ]);

const jsonForms = (secret: string): readonly string[] => {
  const json = JSON.stringify(secret).slice(1, -1);
  return [
    json,
    JSON.stringify(json).slice(1, -1),
    json.replaceAll('/', '\\/'),
    ...unicodeForms(json),
  ];
};

const urlForms = (secret: string): readonly (string | undefined)[] => {
  const url = readOrDefault(() => encodeURIComponent(secret), null);
  return [
    url ?? undefined,
    readOrDefault(() => encodeURI(secret), undefined),
    url?.replaceAll('%20', '+'),
    url?.replace(/%[0-9A-F]{2}/g, (hex) => hex.toLowerCase()),
  ];
};

const htmlForm = (secret: string): string =>
  secret
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const urlSafe = (base64: string): string =>
  base64
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/(?<!=)=+$/, '');

// The value starting `offset` bytes into what is encoded: in "user:secret" the secret does not
// start on a base64 boundary.
const base64At = (bytes: Buffer, offset: number): readonly string[] => {
  const whole = Buffer.concat([Buffer.alloc(offset), bytes]).toString('base64');
  // Only the characters made of the secret's own bits, whatever comes before or after it.
  const first = Math.ceil((offset * 8) / 6);
  const inner = whole.slice(first, Math.floor(((offset + bytes.length) * 8) / 6));
  const forms = offset === 0 ? [whole, inner] : [inner];
  return forms.flatMap((form) => [form, urlSafe(form)]);
};

// The ways one value is commonly written again: inside JSON, in a URL, in HTML, and in base64 at
// any byte offset.
export const variants = (secret: string): string[] => {
  const bytes = Buffer.from(secret, 'utf8');
  const forms = [
    secret,
    ...jsonForms(secret),
    ...urlForms(secret),
    htmlForm(secret),
    ...[0, 1, 2].flatMap((offset) => base64At(bytes, offset)),
  ];
  const usable = forms.filter((form) => typeof form === 'string');
  return [...new Set(usable.filter((form) => form.length >= MIN_LENGTH))];
};
