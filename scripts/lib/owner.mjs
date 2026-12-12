export const OWNER_ONLY = [{ action: 'approve' }, { action: 'allow' }];

const NAME = /(?<![\w.-])phaseproof(?:\.mjs)?(?:@[^\s/;|&]+|#\S+|\.git)?(?=\s)/giu;
const WORD_END = '(?=[\\s;|&)<>]|$)';
const DATA_HEREDOC = /(?:^|[|;&(])\s*(?:cat|tee)\b[^|;&(]*$/u;
const HEREDOC = /^(.*?)<<-?\s*(["']?)([A-Za-z_]\w*)\2(.*)$/u;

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

const label = (entry) => [entry.action, entry.sub, entry.flag].filter(Boolean).join(' ');

export function ownerAction(command, list = OWNER_ONLY) {
  const text = withoutDataHeredocs(String(command ?? '')).replace(/["'`]/g, ' ');
  for (const name of text.matchAll(NAME)) {
    const rest = text.slice(name.index + name[0].length);
    const line = /^[^;|&\n]*/u.exec(rest)[0];
    const words = line.split(/\s+/).filter(Boolean);
    if (words[0] === '--') words.shift();
    for (const entry of list) {
      if (words[0] !== entry.action || (entry.sub && words[1] !== entry.sub)) continue;
      if (entry.flag && !words.includes(entry.flag)) continue;
      return label(entry);
    }
  }
  return null;
}

export const ownerSkill = (action) => `/phaseproof:${action.split(' ')[0]}`;
