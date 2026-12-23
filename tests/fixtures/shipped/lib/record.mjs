// Turns a case into the text that is stored, and reads stored files back.
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { changes, snapshot } from './snapshot.mjs';

const LARGE = 200000;
const REPEATED = 2000;
// Spaces and tabs at the end of a line would not be seen in a review, so they are spelled out. The lookbehind keeps it linear.
const marked = (line) => line.replaceAll('\r', '\\r').replace(/(?<![ \t])[ \t]+$/, (end) => end.replaceAll(' ', '\\s').replaceAll('\t', '\\t'));
export const block = (text) => text.split('\n').map((line) => (line ? `| ${marked(line)}` : '|')).join('\n');
const shown = (title, text) => (text ? `${title}\n${block(text)}\n` : '');

// A report is written in more than one place. The second copy only says which file it repeats.
function filesText(found, masker, seen) {
  const ordered = found
    .map((f) => ({ ...f, key: masker.sortKey(f.path) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.time - b.time));
  const entries = ordered.map((f) => {
    const path = masker.mask(f.path);
    if (f.sign === '-' || f.text === null) return `${f.sign} ${path}\n`;
    const text = masker.mask(f.text);
    const same = text.length > REPEATED ? seen.get(text) : undefined;
    if (text.length > REPEATED && !same) seen.set(text, path);
    const body = same ? `| (the same as ${same})` : text.includes('\0') ? '| (binary)' : text.length > LARGE ? `| (${text.split('\n').length} lines, too large to keep)` : block(text);
    return `${f.sign} ${path}\n${body}\n`;
  });
  return entries.length ? `files\n${entries.join('')}` : '';
}

// An argument or an input too long to repeat is shown the first time only.
const LONG = 200;

function argument(value, masker, seen) {
  const text = masker.mask(value);
  if (text.length <= LONG) return /^[^\s"']+$/.test(text) ? text : JSON.stringify(text);
  const known = seen.get(text);
  if (known) return `(long text ${known})`;
  seen.set(text, seen.size + 1);
  return `(long text ${seen.size}:\n${text}\n)`;
}

// Numbers are left out of the key: a port or an id must not decide the order.
const callKey = ({ program, args, stdin }, masker) => masker.sortKey(JSON.stringify([program, args, stdin])).replace(/\d+/g, '#');

// What the fake programs were given during one step. phaseproof asks docker some things while another call still runs,
// so the order of arrival differs from run to run and the calls are sorted.
export function callsText(log, masker, seen) {
  const calls = log.split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const sorted = calls.map((call) => [callKey(call, masker), call]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const lines = sorted.map(([, { program, args, stdin }]) => {
    const given = stdin ? `\n< ${argument(stdin, masker, seen)}` : '';
    // Once more over the joined line, for a value that is known by the words around it.
    return masker.mask(`${program} ${args.map((a) => argument(a, masker, seen)).join(' ')}${given}`);
  });
  return lines.length ? `calls\n${block(lines.join('\n'))}\n` : '';
}

function takeCalls(box) {
  const file = join(box.calls, 'log.jsonl');
  if (!existsSync(file)) return '';
  const log = readFileSync(file, 'utf8');
  rmSync(file);
  return log;
}

async function runStep(box, step, masker, seen, long) {
  if (step.change) {
    await step.change(box);
    return `> ${step.says}\n`;
  }
  const before = snapshot(box);
  const result = await box.run(step.script, step);
  const after = snapshot(box);
  masker.learn(before);
  masker.learn(after);
  const found = changes(before, after);
  const calls = takeCalls(box);
  const command = [step.script, ...(step.args ?? [])].join(' ');
  const where = step.cwd ? ` (in ${step.cwd})` : '';
  const env = Object.entries(step.env ?? {}).map(([k, v]) => `${k}=${v} `).join('');
  return [
    `$ ${masker.mask(`${env}node ${command}${where}`)}\n`,
    shown('stdin', step.stdin && masker.mask(step.stdin)),
    `exit ${result.code}\n`,
    shown('stdout', masker.mask(result.stdout)),
    shown('stderr', masker.mask(result.stderr)),
    filesText(found, masker, seen),
    callsText(calls, masker, long),
  ].join('');
}

export async function recordSteps(box, steps, masker) {
  const parts = [];
  const seen = new Map();
  const long = new Map();
  for (const step of steps) parts.push(await runStep(box, step, masker, seen, long));
  return parts.join('\n');
}

const HEAD = '=== ';

export const joinRecording = (cases) => cases.map(([name, text]) => `${HEAD}${name}\n${text}`).join('\n');

export function splitRecording(text) {
  const found = new Map();
  for (const part of `\n${text}`.split(`\n${HEAD}`).slice(1)) {
    const end = part.indexOf('\n');
    found.set(part.slice(0, end), part.slice(end + 1));
  }
  return found;
}
