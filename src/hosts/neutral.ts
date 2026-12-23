// The reading shared by the tools that send one path or one patch per call.
import { isRecord, parseJson, attempt } from '../kernel';
import { fieldsOf, fileAt, type Answer, type Fields, type HostCall } from './call';
import { patchPaths } from './codex';

export const say = (text: string, code = 0, err = ''): Answer => ({ text, code, err });

export type Arguments = { readonly args: Fields; readonly text: string | null };

const objectOr = (value: unknown): Fields => (isRecord(value) ? value : {});

// A tool's arguments arrive as an object on some tools and as a JSON string on others. A string is
// parsed once; one that is not JSON is kept as text, since a patch tool may be handed the patch.
export const parseArgs = (value: unknown): Arguments => {
  if (typeof value !== 'string') return { args: objectOr(value), text: null };
  const parsed = attempt(() => parseJson(value));
  return parsed.ok ? { args: objectOr(parsed.value), text: null } : { args: {}, text: value };
};

export type Tools = {
  readonly files: readonly string[];
  // File tools judged with care: an argument that is not understood refuses the call.
  readonly careful?: readonly string[];
  readonly patches?: readonly string[];
  readonly shells: readonly string[];
  readonly paths: readonly string[];
  readonly commands: readonly string[];
  readonly patchKeys?: readonly string[];
};

type Found = { readonly found: readonly string[]; readonly unreadable: boolean };

const isText = (value: unknown): value is string =>
  typeof value === 'string' && Boolean(value.trim());

// A list of paths under one key counts path by path.
const strings = (values: readonly unknown[]): string[] => values.flat().filter(isText);

const isStrings = (value: unknown): boolean =>
  typeof value === 'string' ||
  (Array.isArray(value) && value.every((item) => typeof item === 'string'));

// Every path a patch header names, whether or not the text has its Begin line or its newlines
// escaped.
const headerPaths = (text: string): string[] => {
  const readings = [text, text.replaceAll('\\n', '\n')];
  return [...new Set(readings.flatMap((one) => patchPaths(`*** Begin Patch\n${one}`) ?? []))];
};

const isFramedAndEmpty = (patch: string): boolean =>
  /\*\*\* Begin Patch/.test(patch) && !headerPaths(patch).length;

// A patch tool is read with care. Its patch is a string under `input` or `patch`, or the whole
// argument; every path its headers name and every path key are judged together. Any other key, or
// a value that is not a string, makes the call unreadable.
const patchCall = ({ args, text }: Arguments, tools: Tools): Found => {
  const { paths, patchKeys = ['input', 'patch', 'command'] } = tools;
  const known = [...patchKeys, ...paths];
  const isOdd = Object.entries(args).some(
    ([key, value]) => !known.includes(key) || !isStrings(value),
  );
  const patches = [...patchKeys.map((key) => args[key]), text].filter(isText);
  const found = [...patches.flatMap(headerPaths), ...strings(paths.map((key) => args[key]))];
  const isFramed = patches.some(isFramedAndEmpty);
  return { found, unreadable: isOdd || isFramed || !found.length };
};

const isNested = (value: unknown): boolean =>
  Boolean(value) && typeof value === 'object' && !isStrings(value);

// Any other file tool is judged by its path keys alone. What it writes (file_text, old_str,
// content) is never read for paths: it is the file's content, and a patch frame or a header line
// in it is just text. A key that holds an object is not understood.
const fileCall = ({ args }: Arguments, { paths }: Tools): Found => {
  const found = strings(paths.map((key) => args[key]));
  return { found, unreadable: !found.length || Object.values(args).some(isNested) };
};

const plainCall = ({ args }: Arguments, { paths }: Tools): Found => {
  const found = strings(paths.map((key) => args[key]));
  return { found, unreadable: !found.length };
};

const readerFor = (toolName: unknown, { files, patches = [], careful = [] }: Tools) => {
  const names = (list: readonly string[]): boolean => list.some((name) => name === toolName);
  if (names(patches)) return patchCall;
  if (names(careful)) return fileCall;
  return names(files) ? plainCall : null;
};

export type RawCall = { readonly toolName: unknown; readonly rawArgs: unknown };

// A file tool with no readable path is marked unreadable, which the judge refuses on these hosts.
export const neutral = (input: unknown, { toolName, rawArgs }: RawCall, tools: Tools): HostCall => {
  const parsed = parseArgs(rawArgs);
  const fields = fieldsOf(input);
  const event = fields['hook_event_name'] ?? fields['hookEventName'];
  const base = { event, cwd: fields['cwd'], toolName, toolInput: parsed.args, input };
  if (tools.shells.some((name) => name === toolName)) {
    const [command = ''] = strings(tools.commands.map((key) => parsed.args[key]));
    return { ...base, tool: 'shell', command, background: false };
  }
  const reader = readerFor(toolName, tools);
  if (!reader) return { ...base, tool: null };
  const { found, unreadable } = reader(parsed, tools);
  const paths = found.map((path) => fileAt(fields['cwd'], path));
  return { ...base, tool: 'write', paths, unreadable };
};
