import { ALLOWED } from '../../../src/hosts/index.ts';
import { read } from '../../../src/hosts/claude.ts';
import { judge } from '../../../src/hosts/io/index.ts';

export { judge };
export { toProjectPath } from '../../../src/kernel/io/index.ts';

// The old call: a tool as Claude Code names it, judged.
export const decide = ({ root, toolName, toolInput }) => {
  const call = read(JSON.stringify({ tool_name: toolName, tool_input: toolInput }));
  if (call.tool === 'shell') return judge({ root, command: call.command });
  return call.tool === 'write' ? judge({ root, write: call.paths }) : ALLOWED;
};
