import { allowState, loadProviders } from './providers.mjs';
import { firstReviewer } from './first.mjs';
import { hostProblems, installedHosts } from './install.mjs';

const CHECKED = '2026-12-12';
const READ = '2026-12-13';

export const CODEX_LEVEL = 'tested live';
const DOCS = 'built from the docs';

const row = (name, level, blocks, ported, cautions, checked = CHECKED) => ({ name, level, blocks, ported, cautions, checked });
const NOT_YET = 'not supported yet';
const GATE = 'a file edit by the tool\'s own file tools is refused before it happens; a shell command that writes a file is not seen';
const GATE_PORTED = 'write gate and the owner-only guard, first review fetched by the script; no shell report, skills, stop nudge or session note';

export const hostsTable = () => [
  row('Claude Code', 'tested live', 'yes: a file write is refused before it happens, a shell write is reported after', 'everything: write gate, shell report, stop nudge, session note, roles, skills and agents', 'hooks run only while the plugin is enabled; a hook that errors lets the call through; the claude provider that fetches a review ran once for real (2026-12-12, a tiny docs review) and has had no wider use'),
  row('Codex CLI', CODEX_LEVEL, 'yes for file edits (refused before); a shell write is reported after', 'write gate, shell report, skills, first review fetched by the script', 'hooks load only for a trusted project and after you review them with /hooks; a hook that times out or errors lets the call through; no stop nudge or session note; a file written by an MCP tool is not seen; Codex\'s shell has no terminal, so an owner-only action run there by the short name is refused by the terminal rule as well as by the hook'),
  row('GitHub Copilot CLI', DOCS, `yes: ${GATE}`, GATE_PORTED, 'a hook that times out lets the call through, while one that crashes or exits non-zero refuses every call (including on a machine without phaseproof, because the config names this machine\'s path: do not commit it); Copilot also reads .claude/settings.json; the keys inside a file tool\'s arguments are not in its hook reference, `path`, `file_path`, `filePath` and `paths` are read; repository hooks need workspace admission and managed settings can block them, and then there is no gate; in a sandboxed session a hook may only read the folder its config was loaded from, so a command pointing at the plugin\'s folder can crash, and a crash refuses every call', READ),
  row('Gemini CLI', DOCS, `yes: ${GATE}`, GATE_PORTED, 'any exit code but 2 is a warning and the call goes ahead; what a timeout does is not stated; a changed project hook must be accepted again by the user; replaced by Antigravity for unpaid-tier and Google One users', READ),
  row('Antigravity CLI', DOCS, `yes: ${GATE}`, GATE_PORTED, 'the page documents the JSON answer and no exit code, and nothing about a crash or a timeout; headless runs are documented to exit 0 when an action is soft-denied for lack of approval, and the page says nothing about a hook refusal', READ),
  row('Devin CLI', NOT_YET, 'would be yes (exit 2 or a block decision)', 'nothing', 'the reference prints no message for a file write and does not name the keys of its write, edit and apply_patch tools; one hook message pasted into an issue would settle it', READ),
  row('Mistral Vibe', NOT_YET, 'unclear (a pre_tool hook can deny, per its docs)', 'nothing', 'its docs name the hook pre_tool and its 2.15.0 release notes call an experimental one before_tool, so which a real install reads is unclear; project hooks load for trusted folders only', READ),
  row('Cursor', NOT_YET, 'unknown', 'nothing', 'the hook docs redirect to other products and disagree with each other'),
  row('Windsurf', NOT_YET, 'unknown', 'nothing', 'the hook docs redirect to another product and are unresolved'),
  row('Cline', NOT_YET, 'unknown', 'nothing', 'two config formats disagree'),
  row('Roo Code', NOT_YET, 'unknown', 'nothing', 'two config formats disagree'),
  row('opencode', NOT_YET, 'unknown', 'nothing', 'an open bug in how its hooks see calls made by subagents'),
  row('Aider', 'advisory', 'no: it has no hook that can refuse a write, so a gate for it is not supported yet', 'nothing', 'reviews and the gate run beside it; nothing stops a write'),
];

const KEYS = { 'Claude Code': 'claude', 'Codex CLI': 'codex', 'GitHub Copilot CLI': 'copilot', 'Gemini CLI': 'gemini', 'Antigravity CLI': 'antigravity' };

export function formatHosts(rows, installed = []) {
  const width = (key) => Math.max(...rows.map((r) => r[key].length));
  const lines = [];
  for (const r of rows) {
    const mark = installed.includes(KEYS[r.name]) ? ' (installed here)' : '';
    lines.push(`${r.name.padEnd(width('name'))}  ${r.level.padEnd(width('level'))}  blocks writes: ${r.blocks}${mark}`);
    lines.push(`    ported: ${r.ported}`, `    watch for: ${r.cautions}`, `    checked ${r.checked}`);
  }
  return lines.join('\n');
}

const HOOK_TIME = '  - Time: the hook took 0.04 to 0.05 s per call on a repository of 30,000 tracked files (2026-12-13, macOS, Node 22), far under its 30 s limit. A much slower disk or a cold start can still be slower.';
const FROM_DOCS = `Status: built from the docs on ${READ}, not yet run on a live install.`;
const COMMON = [
  '  - A file edit by the tool\'s file tools is refused before it happens. A shell command that writes a file is not seen or reported on this tool.',
  '  - The installed hook config is protected from the tool\'s file tools, and approve and gate refuse once phaseproof\'s entry is removed or changed; a shell command that deletes or rewrites the config file is not stopped.',
  '  - A file written by an MCP tool is not seen. No skills, stop nudge or session note: run phaseproof commands in a terminal.',
  '  - A file tool whose path phaseproof cannot read is refused, open or closed, with a message naming the tool.',
];
const first = (name) => `Reviews are fetched by the script. Before the first one the owner runs phaseproof allow claude, or names another first reviewer in roles and allows that one. ${name} has had no live run, so paste one hook message into an issue ("My tool\'s hook messages") if something differs.`;

export const LIMITS = {
  copilot: [
    'What the Copilot CLI host cannot do:', ...COMMON,
    '  - A hook that times out (30 s) lets the call through. One that crashes or exits non-zero refuses the call, and so does a machine where the path in the config does not exist: the config names this machine\'s folder, so do not commit .github/hooks/phaseproof.json. Copilot\'s cloud agent also reads that folder.',
    '  - Copilot also reads .claude/settings.json in the repository. phaseproof does not rely on it.',
    '  - The hook reference does not list the keys inside a file tool\'s arguments. phaseproof reads `path`, `file_path`, `filePath` and `paths` for file tools, and patch text from `apply_patch`\'s patch values only. The arguments are parsed once. On a file tool, an unknown key holding an object is refused and one holding plain text is ignored; on `apply_patch`, any unknown key is refused. A call whose path cannot be read is refused.',
    '  - Repository hooks need workspace admission, and managed settings (`allowManagedHooksOnly`, `strictPluginOnlyCustomization`) block them. Without admission there is no gate and phaseproof cannot see that; `disableAllHooks` turns it off too.',
    '  - In a sandboxed session a hook may read only the folder its config was loaded from. The hook command points at the plugin\'s folder, so it may crash there, and on Copilot a crash refuses every call. The reference says a hook can read the folder it was loaded from, so a copy of the hook scripts under .github/hooks/ would be the remedy. This release does not build that.',
    HOOK_TIME,
    FROM_DOCS, first('Copilot'),
  ],
  gemini: [
    'What the Gemini CLI host cannot do:', ...COMMON,
    '  - Only exit code 2 refuses. Any other failure is a warning and the call goes ahead. The page does not say what a timeout does (the hook is set to 30 s).',
    '  - A project hook that changes is untrusted until you accept it in Gemini; phaseproof cannot do that for you.',
    '  - Gemini CLI is being replaced by Antigravity for unpaid-tier and Google One users.',
    HOOK_TIME,
    FROM_DOCS, first('Gemini'),
  ],
  antigravity: [
    'What the Antigravity CLI host cannot do:', ...COMMON,
    '  - The page documents a JSON refusal and no exit code, and says nothing about a crash or a timeout (the hook is set to 30 s). If either lets the call through, nothing stops it.',
    '  - Headless runs: the page says an action that needs approval it cannot get is soft-denied, the run continues and exits 0. It does not say what a hook\'s refusal does there.',
    HOOK_TIME,
    FROM_DOCS, first('Antigravity'),
  ],
  codex: [
    'What the Codex host cannot do:',
    '  - A file edit is refused before it happens. A shell command is reported after it ran; phaseproof does not undo it.',
    '  - A hook that times out, errors or cannot start lets the call through. A file written by an MCP tool is not seen.',
    '  - The stop nudge and the session note stay Claude Code features.',
    'Codex loads project hooks only for a trusted project, and only after you review them: open Codex in this folder, trust the project, then trust phaseproof\'s hooks with /hooks. phaseproof cannot do that for you, and never writes in ~/.codex; when you trust the project Codex itself records it in ~/.codex/config.toml, with the hook trust.',
    'Reviews are fetched by the script. Before the first one the owner runs phaseproof allow claude, or names another first reviewer in roles and allows that one. The claude provider ran once for real, on 2026-12-12, on a tiny docs review.',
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
