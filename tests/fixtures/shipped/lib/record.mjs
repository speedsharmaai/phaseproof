// Turns a case into the text that is stored, and reads stored files back.
import { changes, snapshot } from './snapshot.mjs';

const LARGE = 40000;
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

async function runStep(box, step, masker, seen) {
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
  ].join('');
}

export async function recordSteps(box, steps, masker) {
  const parts = [];
  const seen = new Map();
  for (const step of steps) parts.push(await runStep(box, step, masker, seen));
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
