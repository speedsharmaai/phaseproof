export const OWNER_ONLY = [{ action: 'approve' }, { action: 'allow' }];

const HEREDOC = /^(.*?)<<-?\s*(["']?)([A-Za-z_]\w*)\2(.*)$/u;
const DATA_HEREDOC = /(?:^|[|;&(])\s*(?:cat|tee)\b[^|;&(]*$/u;
const NAME = /^(?:.*[\\/])?phaseproof(?:\.mjs)?(?:@[^\s/]*|#\S*|\.git)?$/iu;
const PACKAGE = /(?:^|[/:@])phaseproof(?:@[^\s/]*|#\S*|\.git)?$/iu;
const RUNNERS = new Set(['npx', 'bunx', 'pnpx', 'pnpm', 'npm', 'yarn']);
const PREFIXES = new Set(['time', 'timeout', 'env', 'nice', 'nohup', 'sudo', 'doas', 'command', 'exec', 'stdbuf', 'caffeinate', 'setsid']);
const VALUE_OPTIONS = new Set(['-u', '-n', '-o', '-i', '-e', '-g', '-C', '-D', '-t', '-s', '-k']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'busybox']);
const ASSIGN = /^[A-Za-z_]\w*=/u;

function withoutDataHeredocs(command) {
  const out = [];
  let end = null;
  for (const line of command.split('\n')) {
    if (end !== null) {
      if (line.trim() === end) end = null;
      continue;
    }
    out.push(line);
    const m = HEREDOC.exec(line);
    if (m && !m[1].endsWith('<') && DATA_HEREDOC.test(m[1]) && !/[|;&`]|\$\(/u.test(m[4])) end = m[3];
  }
  return out.join('\n');
}

function segments(text) {
  const out = [];
  let cur = '';
  let quote = null;
  const cut = () => {
    out.push(cur);
    cur = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote === "'") {
      if (c === "'") quote = null;
      else cur += c;
    } else if (c === '\\') cur += text[++i] ?? '';
    else if (quote === '"') {
      if (c === '"') quote = null;
      else if (c === '`') cut();
      else if (c === '$' && text[i + 1] === '(') {
        cut();
        i++;
      }
      else cur += c;
    } else if (c === "'" || c === '"') quote = c;
    else if (/[;\n|&()`<>]/u.test(c)) cut();
    else cur += c;
  }
  cut();
  return out.map((s) => s.split(/\s+/u).filter(Boolean)).filter((w) => w.length);
}

const label = (entry) => [entry.action, entry.sub, entry.flag].filter(Boolean).join(' ');

function entryFor(words, list) {
  const rest = words[0] === '--' ? words.slice(1) : words;
  return list.find((e) => rest[0]?.toLowerCase() === e.action && (!e.sub || rest[1] === e.sub) && (!e.flag || rest.includes(e.flag)));
}

function afterName(words, isName, list) {
  for (let at = 0; at < words.length; at++) {
    const hit = isName(words[at]) ? entryFor(words.slice(at + 1), list) : null;
    if (hit) return hit;
  }
  return null;
}

function judge(words, list) {
  let at = words.findIndex((w) => !ASSIGN.test(w));
  while (at !== -1 && at < words.length) {
    const head = words[at].replace(/^.*[\\/]/u, '');
    const rest = words.slice(at + 1);
    if (NAME.test(words[at])) return entryFor(rest, list);
    if (RUNNERS.has(head)) return afterName(rest, (w) => PACKAGE.test(w), list);
    if (head === 'eval' || head === 'xargs' || (SHELLS.has(head) && rest.some((w) => /^-[a-z]*c[a-z]*$/u.test(w)))) return afterName(rest, (w) => NAME.test(w) || PACKAGE.test(w), list);
    if (!PREFIXES.has(head)) return null;
    let j = at + 1;
    let counted = false;
    while (j < words.length) {
      const w = words[j];
      if (w.startsWith('-')) j += VALUE_OPTIONS.has(w) ? 2 : 1;
      else if (ASSIGN.test(w)) j++;
      else if (head === 'timeout' && !counted && /^\d+[smhd]?$/u.test(w)) {
        counted = true;
        j++;
      } else break;
    }
    at = j;
  }
  return null;
}

export function ownerAction(command, list = OWNER_ONLY) {
  const raw = String(command ?? '');
  for (const e of list) {
    if (/\bxargs\b/u.test(raw) && /phaseproof\.mjs/iu.test(raw) && !e.sub && !e.flag && new RegExp(`\\b${e.action}\\b`, 'iu').test(raw)) return label(e);
    for (const m of raw.matchAll(new RegExp(`phaseproof\\.mjs["']?\\s+(?:--\\s+)?${e.action}\\b`, 'giu'))) {
      const rest = raw.slice(m.index + m[0].length).split(/[;|&\n]/u)[0].split(/\s+/u).filter(Boolean);
      if ((!e.sub || rest[0] === e.sub) && (!e.flag || rest.includes(e.flag))) return label(e);
    }
  }
  for (const words of segments(withoutDataHeredocs(raw))) {
    const hit = judge(words, list);
    if (hit) return label(hit);
  }
  return null;
}

export const ownerSkill = (action) => `/phaseproof:${action.split(' ')[0]}`;
