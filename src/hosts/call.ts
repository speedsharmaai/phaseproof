// The one shape every tool's hook message is read into, and what goes back.
import { resolve, isAbsolute } from 'node:path';
import { isRecord, parseJson } from '../kernel';

export type Fields = Readonly<Record<string, unknown>>;

type Message = {
  readonly event: unknown;
  readonly cwd: unknown;
  readonly id?: unknown;
  readonly toolName: unknown;
  // The tool's own arguments and the whole message, as they arrived.
  readonly toolInput: unknown;
  readonly input: unknown;
};

export type HostCall = Message &
  (
    | { readonly tool: 'agent' | null }
    | { readonly tool: 'shell'; readonly command: string; readonly background: boolean }
    | {
        readonly tool: 'write';
        readonly paths: readonly string[];
        readonly unreadable?: boolean;
      }
  );

export type Decision =
  | { readonly kind: 'deny'; readonly reason: unknown }
  | { readonly kind: 'context'; readonly text: unknown }
  | { readonly kind: 'update'; readonly input: unknown }
  | {
      readonly kind: 'report';
      readonly message: unknown;
      readonly notice: unknown;
      readonly failure?: unknown;
    };

export type Answer = { readonly text: string; readonly code: number; readonly err?: string };

export type Adapter = {
  readonly name: string;
  readonly read: (raw: string) => HostCall;
  readonly answer: (decision: Decision | null | undefined) => Answer;
};

// A value with no fields answers none; null and undefined have no message in them at all.
export const fieldsOf = (value: unknown): Fields => {
  if (value === null || value === undefined) throw new TypeError('the hook message is empty');
  return isRecord(value) ? value : {};
};

export const parseMessage = (raw: string): { readonly input: unknown; readonly fields: Fields } => {
  const input = parseJson(raw);
  return { input, fields: fieldsOf(input) };
};

const folderOf = (cwd: unknown): string => {
  if (typeof cwd === 'string') return cwd;
  throw new TypeError('the hook message names no folder to read the path from');
};

// The folder is asked for even with a full path: on Windows one without a drive takes the
// folder's. A message with an unusable folder still names a full path.
export const fileAt = (cwd: unknown, path: string): string =>
  typeof cwd !== 'string' && isAbsolute(path) ? resolve(path) : resolve(folderOf(cwd ?? '.'), path);
