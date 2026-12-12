import { neutral, phrase, say } from './common.mjs';

export const name = 'antigravity';

export function read(raw) {
  const input = JSON.parse(raw);
  const call = input.toolCall ?? {};
  return neutral(input, call.name, call.args, { files: ['write_file', 'edit_file'], shells: ['run_command'], paths: ['Path', 'TargetFile'], commands: ['CommandLine'] });
}

// The page documents the JSON answer and no exit code, and marks `decision` as required.
export const answer = (d) => say(JSON.stringify(d?.kind === 'deny' ? { decision: 'deny', reason: phrase(d.reason) } : { decision: 'allow' }));
