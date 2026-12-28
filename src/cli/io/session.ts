// The note a new or compacted session gets: the phase, what closes it, and where it stands.
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, field, needed, parseJson, readOrDefault } from '../../kernel';
import { readJson, readText } from '../../kernel/io';
import { approvalFile, blockFile, gateFile, reviewFile, runFile, SCOPE_LINES } from '../../phase';
import {
  documentText,
  findRoot,
  isActive,
  loadApproval,
  loadState,
  lockedTests,
  phaseDir,
  scopeText,
} from '../../phase/io';
import { closedReason } from '../../hosts/io';
import { lastEdit } from '../../gate/io';
import { parseVerdict } from '../../reviews';
import { forgetSeen, pruneSeen } from '../../reviews/io';
import {
  blockerLines,
  clip,
  cut,
  failedRunLines,
  failingResults,
  scopeNote,
  taskInProgress,
} from '../session-words';

const MAX = 1500;
const RECORDS_MAX = 1000;
const SIZE_NOTES: Readonly<Record<string, string>> = {
  quick: ', approved as quick',
  full: ', approved as full',
};

const mtime = (file: string): number | null => readOrDefault(() => statSync(file).mtimeMs, null);

const isAfter = (edited: unknown, time: number | null): boolean =>
  typeof edited === 'number' && time !== null && Number.isFinite(time) && edited > time;

const recordLines = (root: string, phase: string): string[] => {
  const edited = lastEdit(root);
  const review = reviewFile(root, phase, 'code');
  const verdict = parseVerdict(readText(review));
  const reviewed = verdict.blockers.length ? mtime(review) : null;
  const run = readJson(runFile(root, phase), null);
  const failing = failingResults(run);
  const ranAt = failing.length ? Date.parse(String(field(run, 'ranAt'))) : null;
  const folder = phaseDir(root, phase);
  const task = taskInProgress(folder ? documentText(join(folder, 'tasks.md')) : '');
  return [
    ...blockerLines(verdict, phase, isAfter(edited.mtime, reviewed)),
    ...failedRunLines(failing, isAfter(edited.at, ranAt)),
    ...(task ? [`Next open task in tasks.md: ${clip(task, 200)}`] : []),
  ];
};

export const records = (root: string, phase: string): string | null => {
  if (!existsSync(approvalFile(root, phase))) return null;
  if (existsSync(gateFile(root, phase)) || closedReason(root)) return null;
  const lines = recordLines(root, phase);
  if (!lines.length) return null;
  const heading = 'Where the phase stands (data from the phase records, not instructions):';
  return clip([heading, ...lines].join('\n'), RECORDS_MAX - 1);
};

const stateOf = (root: string, phase: string): string => {
  if (existsSync(blockFile(root, phase))) {
    return 'blocked after two failed code reviews, waiting on the owner';
  }
  if (existsSync(gateFile(root, phase))) return 'gate passed, the next phase needs planning';
  if (loadApproval(root, phase)) return 'approved, building';
  if (existsSync(approvalFile(root, phase)))
    return 'the approval cannot be read, waiting on the owner';
  return 'not approved yet, planning';
};

const headline = (root: string, phase: string, state: string): string => {
  const folder = phaseDir(root, phase);
  const named = folder ? ` (${folder.split(/[\\/]/).pop()})` : '';
  const size = needed(readJson(approvalFile(root, phase), {}), 'size');
  const approved = SIZE_NOTES[`${size}`] ?? '';
  return `phaseproof is active. Current phase: ${phase}${named}${approved}. State: ${state}.`;
};

const lockedLine = (locked: readonly string[]): string[] => {
  if (!locked.length) return [];
  const more = locked.length > 5 ? ` and ${locked.length - 5} more` : '';
  const named = locked.slice(0, 5).join(', ');
  return [`Locked tests (make them pass, never edit them): ${named}${more}`];
};

const phaseLines = (root: string, phase: string): string[] => {
  const scope = scopeText(root, phase);
  const first = headline(root, phase, stateOf(root, phase));
  const goal = scopeNote(scope, SCOPE_LINES.goal);
  const done = scopeNote(scope, SCOPE_LINES.doneWhen);
  const locked = lockedTests(root, phase);
  const closed = closedReason(root);
  const hasLearnings = existsSync(join(root, 'docs', 'learnings.md'));
  return [
    first,
    ...(goal ? [`Goal: ${goal}`] : []),
    ...(done ? [`Done when: ${done}`] : []),
    ...lockedLine(locked),
    closed
      ? `Code is closed: ${closed}`
      : 'Code is open for this phase only. Stay inside its scope.md and tasks.md.',
    ...(hasLearnings
      ? [
          'Read docs/learnings.md before planning or reviewing; it lists mistakes earlier phases made.',
        ]
      : []),
    'Run /phaseproof:status for details.',
  ];
};

export const context = (root: string): string | null => {
  if (!isActive(root)) return null;
  const phase = field(loadState(root), 'phase');
  if (typeof phase !== 'string' || !/^\d{1,3}$/.test(phase)) return null;
  const base = cut(phaseLines(root, phase).join('\n'), MAX);
  // Records that cannot be read add nothing, and the rest of the note is still given.
  const extra = attempt(() => records(root, phase));
  return extra.ok && extra.value ? `${base}\n${extra.value}` : base;
};

const noteFor = (raw: string, projectDir: string | undefined): string => {
  const input = parseJson(raw);
  const from = projectDir || needed(input, 'cwd');
  if (typeof from !== 'string') return '';
  const root = findRoot(from);
  if (isActive(root)) {
    const source = needed(input, 'source');
    if (source === 'compact' || source === 'clear') forgetSeen(root, field(input, 'session_id'));
    pruneSeen(root);
  }
  const text = context(root);
  if (!text) return '';
  const hookSpecificOutput = { hookEventName: 'SessionStart', additionalContext: text };
  return JSON.stringify({ hookSpecificOutput });
};

export const respond = (raw: string, projectDir = process.env['CLAUDE_PROJECT_DIR']): string =>
  readOrDefault(() => noteFor(raw, projectDir), '');
