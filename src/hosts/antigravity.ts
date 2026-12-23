// Antigravity's hook message in, and its answer out.
import { fieldsOf, parseMessage, type Answer, type Decision, type HostCall } from './call';
import { phrase } from './codex';
import { neutral, say, type Tools } from './neutral';

export const name = 'antigravity';

const TOOLS: Tools = {
  files: ['write_file', 'edit_file'],
  shells: ['run_command'],
  paths: ['Path', 'TargetFile'],
  commands: ['CommandLine'],
};

export const read = (raw: string): HostCall => {
  const { input, fields } = parseMessage(raw);
  const call = fieldsOf(fields['toolCall'] ?? {});
  return neutral(input, { toolName: call['name'], rawArgs: call['args'] }, TOOLS);
};

// The page documents the JSON answer and no exit code, and marks `decision` as required.
export const answer = (decision: Decision | null | undefined): Answer => {
  const output =
    decision?.kind === 'deny'
      ? { decision: 'deny', reason: phrase(decision.reason) }
      : { decision: 'allow' };
  return say(JSON.stringify(output));
};
