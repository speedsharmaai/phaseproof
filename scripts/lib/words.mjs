import { OWNER_ONLY } from './owner.mjs';

const OWNER_WORDS = OWNER_ONLY.map((e) => e.action);

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);
const MAX_DEPTH = 3;
export const MAX_READ = 64 * 1024;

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

// Reads a command as words, the way a shell would split it, and keeps nothing else:
// no command position, no prefixes. Quotes make one word; `;`, `&&`, `||`, `&`, `|`,
// parentheses and line breaks end a command. `$(...)` and backticks, inside double
// quotes or outside, are read as a command of their own and their words are also
// counted in the command around them.
export function words(text) {
  const segments = [];
  const stack = [];
  let segment = [];
  let pipeline = 0;
  let value = '';
  let started = false;
  let quote = '';
  let depth = 0;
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
  const open = (kind) => {
    stack.push({ segment, value, started, quote, depth, kind });
    segment = [];
    value = '';
    started = false;
    quote = '';
    depth = 0;
  };
  const close = () => {
    endWord();
    const inner = segment;
    if (inner.length) segments.push({ words: inner, pipeline });
    ({ segment, value, started, quote, depth } = stack.pop());
    segment.push(...inner);
  };
  const chars = [...withoutHeredocs(text)];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const top = stack.at(-1);
    if (quote === "'") {
      if (c === "'") quote = '';
      else value += c;
    } else if (quote === '$') {
      if (c === '\\' && i + 1 < chars.length) value += chars[++i];
      else if (c === "'") quote = '';
      else value += c;
    } else if (c === '$' && chars[i + 1] === '(') {
      open('paren');
      i++;
    } else if (c === '`') {
      if (top?.kind === 'tick') close();
      else open('tick');
    } else if (quote === '"') {
      if (c === '"') quote = '';
      else if (c === '\\' && '"\\$`'.includes(chars[i + 1] ?? '')) value += chars[++i];
      else value += c;
    } else if (c === '$' && chars[i + 1] === "'") {
      quote = '$';
      started = true;
      i++;
    } else if (c === "'" || c === '"') {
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
    else if (c === '(') {
      depth++;
      endSegment(false);
    } else if (c === ')') {
      if (depth === 0 && top?.kind === 'paren') close();
      else {
        depth = Math.max(0, depth - 1);
        endSegment(false);
      }
    } else {
      value += c;
      started = true;
    }
  }
  while (stack.length) close();
  endSegment(false);
  return segments;
}

const nameOf = (word) => word.replace(/#.*$/, '').replace(/@[^/]*$/, '').split('/').pop().replace(/\.(mjs|js|cmd|exe|git)$/i, '').toLowerCase();
const isPhaseproof = (word) => nameOf(word) === 'phaseproof';
const lastPart = (word) => word.split('/').pop().toLowerCase();
const DASH_C = /^-[a-z]*c[a-z]*$/i;

function inSegment(list, actions, depth) {
  const at = list.findIndex(isPhaseproof);
  if (at !== -1) {
    const hit = list.slice(at + 1).find((w) => actions.includes(w.toLowerCase()));
    if (hit) return hit.toLowerCase();
  }
  if (depth >= MAX_DEPTH) return null;
  let sawShell = false;
  let sawEval = false;
  for (let i = 0; i < list.length; i++) {
    if (SHELLS.has(lastPart(list[i]))) sawShell = true;
    else if (sawShell && DASH_C.test(list[i])) {
      sawShell = false;
      const script = list[i + 1] === '--' ? list[i + 2] : list[i + 1];
      const found = script === undefined ? null : ownerWord(script, actions, depth + 1);
      if (found) return found;
    } else if (!sawEval && list[i] === 'eval') {
      sawEval = true;
      const found = ownerWord(list.slice(i + 1).join(' '), actions, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

const readsStdin = (list) => SHELLS.has(lastPart(list[0] ?? '')) && !list.some((w) => DASH_C.test(w));

function oversized(command, actions) {
  if (!/phaseproof/i.test(command)) return null;
  return actions.find((a) => new RegExp(`\\b${a}\\b`, 'i').test(command)) ?? null;
}

// The owner-only action a command runs, or null. An action counts when a word that is
// `phaseproof` (or a path or package address ending in it) is followed, in the same
// command, by a word that is the action. With xargs the action may come from anywhere in
// the pipeline, because it can arrive on standard input; a quoted string is read again
// when the stage right after it is a shell reading standard input. Past 64 KB the
// command is not read word by word: it is refused when it holds both `phaseproof` and an
// action word, and allowed otherwise.
export function ownerWord(command, actions = OWNER_WORDS, depth = 0) {
  const text = String(command ?? '');
  if (text.length > MAX_READ) return oversized(text, actions);
  const segments = words(text);
  for (const s of segments) {
    const found = inSegment(s.words, actions, depth);
    if (found) return found;
  }
  const byPipeline = new Map();
  for (const s of segments) byPipeline.set(s.pipeline, [...(byPipeline.get(s.pipeline) ?? []), s]);
  for (const stages of byPipeline.values()) {
    if (depth < MAX_DEPTH) {
      for (let k = 1; k < stages.length; k++) {
        if (!readsStdin(stages[k].words)) continue;
        const fed = ownerWord(stages[k - 1].words.join(' ').replace(/\\[nt]/g, ' '), actions, depth + 1);
        if (fed) return fed;
      }
    }
    const all = stages.flatMap((s) => s.words);
    if (!all.some((w) => lastPart(w) === 'xargs') || !all.some(isPhaseproof)) continue;
    const hit = all.flatMap((w) => w.split(/\s+/)).find((w) => actions.includes(w.toLowerCase()));
    if (hit) return hit.toLowerCase();
  }
  return null;
}
