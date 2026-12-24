import { isRecord, readOrDefault } from '../../kernel';
import { PROVIDER_FIELDS, type Settings } from './settings';

export type Problem = { readonly key: string; readonly message: string };

type Entry = Readonly<Record<string, unknown>>;
type Finding = readonly [field: string, message: string];

const NAME = /^[a-z][a-z0-9-]{0,30}$/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const isWholeAboveZero = (value: unknown): boolean =>
  typeof value === 'number' && Number.isInteger(value) && value > 0;

const limitFindings = (entry: Entry): readonly Finding[] =>
  [
    ['maxChars', 'must be a whole number above 0 (characters)'] as const,
    ['timeoutMs', 'must be a whole number above 0 (milliseconds)'] as const,
  ].filter(([field]) => entry[field] !== undefined && !isWholeAboveZero(entry[field]));

const addressFinding = (baseUrl: unknown): readonly Finding[] => {
  const url = readOrDefault(() => new URL(String(baseUrl)), null);
  if (!url || !['http:', 'https:'].includes(url.protocol)) {
    return [['baseUrl', `${JSON.stringify(baseUrl)} is not an http or https address`]];
  }
  if (!url.username && !url.password) return [];
  const message =
    'must not contain a user name or password; keys come from the environment variable named ' +
    'in keyEnv';
  return [['baseUrl', message]];
};

const keyFinding = (keyEnv: unknown): readonly Finding[] => {
  if (keyEnv === undefined) {
    const message =
      'is missing. Name the environment variable that holds the key, or write null when the ' +
      'server needs none';
    return [['keyEnv', message]];
  }
  if (keyEnv === null || (typeof keyEnv === 'string' && ENV_NAME.test(keyEnv))) return [];
  return [['keyEnv', 'must be the name of an environment variable (not the key itself), or null']];
};

const headerFinding = (headers: unknown): readonly Finding[] => {
  const isTextObject =
    isRecord(headers) && Object.values(headers).every((value) => typeof value === 'string');
  return headers === undefined || isTextObject
    ? []
    : [['headers', 'must be an object of text values']];
};

const argumentsFinding = (command: unknown): readonly Finding[] => {
  const isList =
    Array.isArray(command) &&
    command.length > 0 &&
    command.every((argument) => typeof argument === 'string' && argument);
  const message =
    'must be a list of arguments, the program first, like ["codex", "exec", "{prompt}"]';
  return isList ? [] : [['command', message]];
};

const commandFindings = ({ command, input }: Entry): readonly Finding[] => {
  const isKnownInput = input === undefined || input === 'stdin' || input === 'arg';
  const lacksPrompt = input === 'arg' && Array.isArray(command) && !command.includes('{prompt}');
  const findings: Finding[] = [...argumentsFinding(command)];
  if (!isKnownInput) findings.push(['input', 'must be "stdin" or "arg"']);
  if (lacksPrompt) findings.push(['command', 'needs a {prompt} argument when input is "arg"']);
  return findings;
};

const kindFindings = (entry: Entry): readonly Finding[] => {
  if (entry['kind'] !== 'http') return commandFindings(entry);
  return [
    ...addressFinding(entry['baseUrl']),
    ...keyFinding(entry['keyEnv']),
    ...headerFinding(entry['headers']),
  ];
};

const fieldFindings = (entry: Entry): readonly Finding[] => {
  // Looked up as written, so a kind that only names a built in property fails as it always has.
  const fields = PROVIDER_FIELDS[String(entry['kind'])];
  if (!fields) {
    const kind = JSON.stringify(entry['kind']);
    return [['kind', `${kind} is not a kind. Use "http" or "command"`]];
  }
  const unknown = Object.keys(entry)
    .filter((field) => !fields.includes(field))
    .map((field): Finding => {
      const known = fields.join(', ');
      return [field, `is not a setting of a ${entry['kind']} provider. Use ${known}`];
    });
  return [...unknown, ...limitFindings(entry), ...kindFindings(entry)];
};

export const providerProblems = (name: string, entry: Entry): readonly Problem[] => {
  const unusable = NAME.test(name)
    ? []
    : [
        {
          key: `providers.${name}`,
          message: 'is not a usable name (lowercase letters, digits and -)',
        },
      ];
  const fields = fieldFindings(entry).map(([field, message]) => ({
    key: `providers.${name}.${field}`,
    message,
  }));
  return [...unusable, ...fields];
};

// The checks are the guard: an entry that passes them all is settings, as it was written.
export const isSettings = (entry: Entry, name: string): entry is Settings =>
  providerProblems(name, entry).length === 0;
