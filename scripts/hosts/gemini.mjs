import { neutral, phrase, say } from './common.mjs';

export const name = 'gemini';

export function read(raw) {
  const input = JSON.parse(raw);
  return neutral(input, input.tool_name, input.tool_input, { files: ['write_file', 'replace'], shells: ['run_shell_command'], paths: ['file_path', 'path', 'absolute_path'], commands: ['command'] });
}

// The page does not say which wins when both an exit code and JSON are given, so only exit 2 and stderr are used.
export const answer = (d) => (d?.kind === 'deny' ? say('', 2, phrase(d.reason)) : say(''));
