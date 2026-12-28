// The gate as the tests ask it: a tool named the way Claude Code names it, and a few calls in
// the order that reads best in a list of cases.
import { ALLOWED, type Judged } from '../src/hosts';
import { read } from '../src/hosts/claude';
import { judge } from '../src/hosts/io';
import { fingerprintOf as fingerprint, reviewDrift as drift } from '../src/gate/io';
import { readWords } from '../src/gate/shell/words';

export type Use = {
  readonly root: string | undefined;
  readonly toolName: string;
  readonly toolInput?: Readonly<Record<string, unknown>>;
};

export const decide = ({ root: given, toolName, toolInput }: Use): Judged => {
  const root = given ?? null;
  const call = read(JSON.stringify({ tool_name: toolName, tool_input: toolInput }));
  if (call.tool === 'shell') return judge({ root, command: call.command });
  return call.tool === 'write' ? judge({ root, write: call.paths }) : ALLOWED;
};

export const fingerprintOf = (
  root: string,
  phase: string,
  kind: string,
  base?: unknown,
): ReturnType<typeof fingerprint> => fingerprint(root, phase, { kind, base });

export const reviewDrift = (
  root: string,
  phase: string,
  approval: unknown,
  reviewText: string,
): ReturnType<typeof drift> => drift(root, phase, { approval, reviewText });

type Segment = { readonly words: readonly string[]; readonly pipeline: number };

// The commands the reader saw, each with the pipeline it stands in.
export const words = (text: unknown): Segment[] =>
  readWords(String(text ?? '')).pipelines.flatMap((commands, pipeline) =>
    commands.map((each) => ({ words: each, pipeline })),
  );
