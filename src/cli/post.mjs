import { closedReason } from '../lib/decide.mjs';
import { recordEdit } from '../gate/io/index.ts';
import { recordDocsReview, recordReview } from '../lib/drift.mjs';
import { recordHistory } from '../lib/history.mjs';
import { hostsOther } from '../phase/io/index.ts';
import { describeViolation, ownerNotice, verify } from '../lib/shell.mjs';
import { findRoot, isActive } from '../lib/project.mjs';
import { HOSTS, hostArg } from '../hosts/index.mjs';

const FILE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit']);

export function respond(raw, projectDir = undefined, host = 'claude') {
  const adapter = HOSTS[host];
  if (!adapter) return '';
  try {
    const call = adapter.read(raw);
    const root = findRoot((host === 'claude' ? projectDir || process.env.CLAUDE_PROJECT_DIR : projectDir) || call.cwd);
    if (call.tool === 'write' && FILE_TOOLS.has(call.toolName)) {
      const file = call.toolInput?.file_path;
      recordReview(root, file);
      if (hostsOther(root)) recordDocsReview(root, file);
      recordHistory(root, file);
      recordEdit(root, file);
      return '';
    }
    if (call.tool !== 'shell' && !(call.tool === 'write' && host === 'codex')) return '';
    const what = call.tool === 'write' ? 'patch' : 'shell command';
    const result = verify(root, call.id);
    if (!result) return '';
    const reason = (isActive(root) && closedReason(root)) || 'the phase was closed when the command started.';
    return adapter.answer({ kind: 'report', message: describeViolation(reason, result, what), notice: ownerNotice(result, what), failure: call.event === 'PostToolUseFailure' }).text;
  } catch {
    return '';
  }
}
