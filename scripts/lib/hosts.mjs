import { allowState, loadProviders } from './providers.mjs';
import { firstReviewer } from './first.mjs';
import { hostProblems, installedHosts } from './install.mjs';

const CHECKED = '2026-12-12';

export const CODEX_LEVEL = 'tested live';

const row = (name, level, blocks, ported, cautions) => ({ name, level, blocks, ported, cautions, checked: CHECKED });
const NOT_YET = 'not supported yet';

export const hostsTable = () => [
  row('Claude Code', 'tested live', 'yes: a file write is refused before it happens, a shell write is reported after', 'everything: write gate, shell report, stop nudge, session note, roles, skills and agents', 'hooks run only while the plugin is enabled; a hook that errors lets the call through; the claude provider that fetches a review ran once for real (2026-12-12, a tiny docs review) and has had no wider use'),
  row('Codex CLI', CODEX_LEVEL, 'yes for file edits (refused before); a shell write is reported after', 'write gate, shell report, skills, first review fetched by the script', 'hooks load only for a trusted project and after you review them with /hooks; a hook that times out or errors lets the call through; no stop nudge or session note; a file written by an MCP tool is not seen; Codex\'s shell has no terminal, so an owner-only action run there by the short name is refused by the terminal rule as well as by the hook'),
  row('GitHub Copilot CLI', NOT_YET, 'would be yes (preToolUse can deny)', 'nothing', 'phase 04, from the published docs; hook timeouts fail open'),
  row('Gemini CLI', NOT_YET, 'would be yes (BeforeTool can deny)', 'nothing', 'phase 04, from the published docs; being replaced by Antigravity'),
  row('Antigravity CLI', NOT_YET, 'would be yes (PreToolUse can deny)', 'nothing', 'phase 04, from the published docs; headless runs exit 0 after a refusal'),
  row('Devin CLI', NOT_YET, 'would be yes (exit 2 or a block decision)', 'nothing', 'phase 04, from the published docs'),
  row('Mistral Vibe', NOT_YET, 'would be yes (pre_tool can deny)', 'nothing', 'phase 04, from the published docs; trusted folders only'),
  row('Cursor', NOT_YET, 'unknown', 'nothing', 'the hook docs redirect to other products and disagree with each other'),
  row('Windsurf', NOT_YET, 'unknown', 'nothing', 'the hook docs are unresolved'),
  row('Cline', NOT_YET, 'unknown', 'nothing', 'two config formats disagree'),
  row('Roo Code', NOT_YET, 'unknown', 'nothing', 'two config formats disagree'),
  row('opencode', NOT_YET, 'unknown', 'nothing', 'an open bug in its hook layer'),
  row('Aider', NOT_YET, 'no (it has no hooks)', 'nothing', 'reviews and the gate could run beside it, but nothing stops a write'),
];

export function formatHosts(rows, installed = []) {
  const width = (key) => Math.max(...rows.map((r) => r[key].length));
  const lines = [];
  for (const r of rows) {
    const mark = installed.includes(r.name.toLowerCase().split(' ')[0]) ? ' (installed here)' : '';
    lines.push(`${r.name.padEnd(width('name'))}  ${r.level.padEnd(width('level'))}  blocks writes: ${r.blocks}${mark}`);
    lines.push(`    ported: ${r.ported}`, `    watch for: ${r.cautions}`, `    checked ${r.checked}`);
  }
  return lines.join('\n');
}

export const LIMITS = {
  codex: [
    'What the Codex host cannot do:',
    '  - A file edit is refused before it happens. A shell command is reported after it ran; phaseproof does not undo it.',
    '  - A hook that times out, errors or cannot start lets the call through. A file written by an MCP tool is not seen.',
    '  - The stop nudge and the session note stay Claude Code features.',
    'Codex loads project hooks only for a trusted project, and only after you review them: open Codex in this folder, trust the project, then trust phaseproof\'s hooks with /hooks. phaseproof cannot do that for you, and never writes in ~/.codex; when you trust the project Codex itself records it in ~/.codex/config.toml, with the hook trust.',
    'Reviews are fetched by the script. Before the first one the owner allows a reviewer: phaseproof allow claude (or codex). The claude provider ran once for real, on 2026-12-12, on a tiny docs review.',
  ],
};

export function hostDiagnostics(root) {
  const hosts = installedHosts(root);
  if (!hosts.length) return [];
  const out = [{ level: 'ok', text: `hosts installed in this project: ${hosts.join(', ')}` }];
  for (const text of hostProblems(root)) out.push({ level: 'FAIL', text });
  if (hosts.includes('codex')) out.push({ level: 'warn', text: 'Codex runs project hooks only for a trusted project and after you review them with /hooks. phaseproof cannot check that; if code is not closed in Codex, look there first' });
  for (const kind of ['docs', 'code']) {
    const first = firstReviewer(root, kind);
    const provider = first && loadProviders(root).providers[first.provider];
    if (first && (!provider || allowState(root, provider, first.provider) !== 'allowed')) out.push({ level: 'warn', text: `no provider is allowed for the first ${kind} review (${first.provider}). The owner runs phaseproof allow ${first.provider}; until then nobody can fetch it` });
  }
  return out;
}
