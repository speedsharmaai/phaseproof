export const OWNER_ONLY = [{ action: 'approve' }, { action: 'allow' }];

const HEREDOC = /^(.*?)<<-?\s*(["']?)([A-Za-z_]\w*)\2(.*)$/u;
const DATA_HEREDOC = /(?:^|[|;&(])\s*(?:cat|tee)\b[^|;&(]*$/u;
const NAME = /^(?:.*[\\/])?phaseproof(?:\.mjs)?(?:@[^\s/]*|#\S*|\.git)?$/iu;
const PACKAGE = /(?:^|[/:@])phaseproof(?:@[^\s/]*|#\S*|\.git)?$/iu;
const RUNNERS = new Set(['npx', 'bunx', 'pnpx', 'pnpm', 'npm', 'yarn']);
const WRAPPERS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'eval', 'env', 'xargs', 'sudo', 'doas', 'time', 'nohup', 'exec', 'command', 'nice', 'timeout', 'setsid', 'busybox', 'node', 'nodejs', 'deno', 'bun']);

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

export function ownerAction(command, list = OWNER_ONLY) {
  const raw = String(command ?? '');
  for (const e of list) {
    for (const m of raw.matchAll(new RegExp(`phaseproof\\.mjs["']?\\s+(?:--\\s+)?${e.action}\\b`, 'giu'))) {
      const rest = raw.slice(m.index + m[0].length).split(/[;|&\n]/u)[0].split(/\s+/u).filter(Boolean);
      if ((!e.sub || rest[0] === e.sub) && (!e.flag || rest.includes(e.flag))) return label(e);
    }
  }
  for (const words of segments(withoutDataHeredocs(raw))) {
    const at = words.findIndex((w) => !/^[A-Za-z_]\w*=/u.test(w));
    if (at === -1) continue;
    const head = words[at].replace(/^.*[\\/]/u, '');
    const hit = NAME.test(words[at]) ? entryFor(words.slice(at + 1), list) : RUNNERS.has(head) ? afterName(words.slice(at + 1), (w) => PACKAGE.test(w), list) : WRAPPERS.has(head) ? afterName(words.slice(at + 1), (w) => NAME.test(w) || PACKAGE.test(w), list) : null;
    if (hit) return label(hit);
  }
  return null;
}

export const ownerSkill = (action) => `/phaseproof:${action.split(' ')[0]}`;
