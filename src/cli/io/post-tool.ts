// The hook after a tool ran: record a saved review or an edit, and report a shell command that
// wrote closed code.
import { field, readOrDefault } from '../../kernel';
import {
  colourNotice,
  describeViolation,
  ownerNotice,
  type Adapter,
  type HostCall,
} from '../../hosts';
import { closedReason } from '../../hosts/io';
import { recordDocsReview, recordEdit, recordReview, verify } from '../../gate/io';
import { findRoot, hostsOther, isActive } from '../../phase/io';
import { recordHistory } from '../../reviews/io';
import { adapterFor } from '../adapter';

const FILE_TOOLS: ReadonlySet<unknown> = new Set(['Write', 'Edit', 'MultiEdit']);

const recordSaved = (root: string, file: unknown): void => {
  recordReview(root, file);
  if (hostsOther(root)) recordDocsReview(root, file);
  recordHistory(root, file);
  recordEdit(root, file);
};

type Ran = { readonly call: HostCall; readonly host: string; readonly root: string };

const report = (adapter: Adapter, { call, host, root }: Ran): string => {
  if (call.tool !== 'shell' && !(call.tool === 'write' && host === 'codex')) return '';
  const what = call.tool === 'write' ? 'patch' : 'shell command';
  const result = verify(root, call.id);
  if (!result) return '';
  const reason =
    (isActive(root) && closedReason(root)) || 'the phase was closed when the command started.';
  const answer = adapter.answer({
    kind: 'report',
    message: describeViolation(reason, result, what),
    notice: colourNotice(ownerNotice(result, what), host, process.env),
    failure: call.event === 'PostToolUseFailure',
  });
  return answer.text;
};

type Message = { readonly raw: string; readonly projectDir: string | undefined };

const folderFrom = (call: HostCall, host: string, projectDir: string | undefined): unknown => {
  const known = host === 'claude' ? projectDir || process.env['CLAUDE_PROJECT_DIR'] : projectDir;
  return known || call.cwd;
};

const afterCall = (adapter: Adapter, host: string, { raw, projectDir }: Message): string => {
  const call = adapter.read(raw);
  const from = folderFrom(call, host, projectDir);
  // Without a folder in text there is nowhere to look and nothing to record.
  if (typeof from !== 'string') return '';
  const root = findRoot(from);
  if (call.tool === 'write' && FILE_TOOLS.has(call.toolName)) {
    recordSaved(root, field(call.toolInput, 'file_path'));
    return '';
  }
  return report(adapter, { call, host, root });
};

// Anything that throws says nothing: a broken hook must not get in anyone's way.
export const respond = (raw: string, projectDir?: string, host = 'claude'): string => {
  const adapter = adapterFor(host);
  if (!adapter) return '';
  return readOrDefault(() => afterCall(adapter, host, { raw, projectDir }), '');
};
