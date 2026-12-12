import { OWNER_ONLY } from './owner.mjs';

const OWNER_WORDS = OWNER_ONLY.map((e) => e.action);

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);
const MAX_DEPTH = 3;

// Reads a command as words, the way a shell would split it, and keeps nothing else:
// no command position, no prefixes. Quotes make one word; `;`, `&&`, `||`, `&`, `|`,
// parentheses, backticks and line breaks end a command.
function withoutHeredocs(text) {
  const lines = String(text ?? '').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i]);
    const m = /<<(-?)\s*(['"]?)([A-Za-z_][\w-]*)\2/.exec(lines[i]);
    if (!m) continue;
    let end = i + 1;
    while (end < lines.length && (m[1] ? lines[end].trim() : lines[end]) !== m[3]) end++;
    i = end < lines.length ? end : lines.length;
    if (end < lines.length) out.push(lines[end].slice(lines[end].indexOf(m[3]) + m[3].length));
  }
  return out.join('\n');
}

export function words(text) {
  const segments = [];
  let segment = [];
  let pipeline = 0;
  let value = '';
  let started = false;
  let quote = '';
  let nested = 0;
  let ticks = false;
  const endWord = () => {
    if (started) segment.push(value);
    value = '';
    started = false;
  };
  const endSegment = (newPipeline) => {
    endWord();
    if (segment.length) segments.push({ words: segment, pipeline });
    segment = [];
    if (newPipeline) pipeline++;
  };
  const chars = [...withoutHeredocs(text)];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (quote === "'") {
      if (c === "'") quote = '';
      else value += c;
    } else if (quote === '$') {
      if (c === '\\' && i + 1 < chars.length) value += chars[++i];
      else if (c === "'") quote = '';
      else value += c;
    } else if (quote === '"') {
      if (c === '"') quote = '';
      else if (c === '\\' && '"\\$`'.includes(chars[i + 1] ?? '')) value += chars[++i];
      else value += c;
    } else if (c === '$' && chars[i + 1] === "'") {
      quote = '$';
      started = true;
      i++;
    } else if (c === '$' && chars[i + 1] === '(') {
      nested++;
      i++;
    } else if (c === ')' && nested > 0) nested--;
    else if (c === '`') ticks = !ticks;
    else if (c === "'" || c === '"') {
      quote = c;
      started = true;
    } else if (c === '\\') {
      if (chars[i + 1] === '\n') i++;
      else if (i + 1 < chars.length) {
        value += chars[++i];
        started = true;
      }
    } else if (c === ' ' || c === '\t' || c === '<' || c === '>') endWord();
    else if (c === '&' || c === '|') {
      const double = chars[i + 1] === c;
      if (double) i++;
      endSegment(c === '&' || double);
    } else if (c === ';' || c === '\n') endSegment(true);
    else if (c === '(' || c === ')') endSegment(false);
    else {
      value += c;
      started = true;
    }
  }
  endSegment(false);
  return segments;
}

const nameOf = (word) => word.replace(/#.*$/, '').replace(/@[^/]*$/, '').split('/').pop().replace(/\.(mjs|js|cmd|exe|git)$/i, '').toLowerCase();
const isPhaseproof = (word) => nameOf(word) === 'phaseproof';
const lastPart = (word) => word.split('/').pop().toLowerCase();

function inSegment(list, actions, depth) {
  const at = list.findIndex(isPhaseproof);
  if (at !== -1) {
    const hit = list.slice(at + 1).find((w) => actions.includes(w.toLowerCase()));
    if (hit) return hit.toLowerCase();
  }
  for (let i = 0; i < list.length; i++) {
    if (SHELLS.has(lastPart(list[i])) && depth < MAX_DEPTH) {
      const flag = list.findIndex((w, j) => j > i && /^-[a-z]*c[a-z]*$/i.test(w));
      const script = flag === -1 ? undefined : list[flag + 1] === '--' ? list[flag + 2] : list[flag + 1];
      if (script !== undefined) {
        const found = ownerWord(script, actions, depth + 1);
        if (found) return found;
      }
    }
    if (list[i] === 'eval' && depth < MAX_DEPTH) {
      const found = ownerWord(list.slice(i + 1).join(' '), actions, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

// The owner-only action a command runs, or null. An action counts when a word that is
// `phaseproof` (or a path or package address ending in it) is followed, in the same
// command, by a word that is the action. With xargs the action may come from anywhere in
// the pipeline, because it can arrive on standard input.
export function ownerWord(command, actions = OWNER_WORDS, depth = 0) {
  const segments = words(command);
  for (const s of segments) {
    const found = inSegment(s.words, actions, depth);
    if (found) return found;
  }
  for (const id of new Set(segments.map((s) => s.pipeline))) {
    const all = segments.filter((s) => s.pipeline === id).flatMap((s) => s.words);
    const shell = all.findIndex((w) => SHELLS.has(lastPart(w)));
    if (shell !== -1 && depth < MAX_DEPTH) {
      const fed = ownerWord(all.filter((_, j) => j !== shell).join(' '), actions, depth + 1);
      if (fed) return fed;
    }
    if (!all.some((w) => lastPart(w) === 'xargs') || !all.some(isPhaseproof)) continue;
    const hit = all.flatMap((w) => w.split(/\s+/)).find((w) => actions.includes(w.toLowerCase()));
    if (hit) return hit.toLowerCase();
  }
  return null;
}
