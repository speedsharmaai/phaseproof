import type { HostName } from './host-config';

const READ = '2026-12-13';
const HOOK_TIME =
  '  - Time: the hook took 0.04 to 0.05 s per call on a repository of 30,000 tracked files (2026-12-13, macOS, Node 22), far under its 30 s limit. A much slower disk or a cold start can still be slower.';
const FROM_DOCS = `Status: built from the docs on ${READ}, not yet run on a live install.`;
const COMMON = [
  "  - A file edit by the tool's file tools is refused before it happens. A shell command that writes a file is not seen or reported on this tool.",
  "  - The installed hook config is protected from the tool's file tools, and approve and gate refuse once phaseproof's entry is removed or changed; a shell command that deletes or rewrites the config file is not stopped.",
  '  - A file written by an MCP tool is not seen. No skills, stop nudge or session note: run phaseproof commands in a terminal.',
  '  - A file tool whose path phaseproof cannot read is refused, open or closed, with a message naming the tool.',
];
const first = (name: string): string =>
  `Reviews are fetched by the script. Before the first one the owner runs phaseproof allow claude, or names another first reviewer in roles and allows that one. ${name} has had no live run, so paste one hook message into an issue ("My tool's hook messages") if something differs.`;

export const LIMITS: Readonly<Record<HostName, readonly string[]>> = {
  copilot: [
    'What the Copilot CLI host cannot do:',
    ...COMMON,
    "  - A hook that times out (30 s) lets the call through. One that crashes or exits non-zero refuses the call, and so does a machine where the path in the config does not exist: the config names this machine's folder, so do not commit .github/hooks/phaseproof.json. Copilot's cloud agent also reads that folder.",
    '  - Copilot also reads .claude/settings.json in the repository. phaseproof does not rely on it.',
    "  - The hook reference does not list the keys inside a file tool's arguments. phaseproof reads `path`, `file_path`, `filePath` and `paths` for file tools, and patch text from `apply_patch`'s patch values only. The arguments are parsed once. On a file tool, an unknown key holding an object is refused and one holding plain text is ignored; on `apply_patch`, any unknown key is refused. A call whose path cannot be read is refused.",
    '  - Repository hooks need workspace admission, and managed settings (`allowManagedHooksOnly`, `strictPluginOnlyCustomization`) block them. Without admission there is no gate and phaseproof cannot see that; `disableAllHooks` turns it off too.',
    "  - In a sandboxed session a hook may read only the folder its config was loaded from. The hook command points at the plugin's folder, so it may crash there, and on Copilot a crash refuses every call. The reference says a hook can read the folder it was loaded from, so a copy of the hook scripts under .github/hooks/ would be the remedy. This release does not build that.",
    HOOK_TIME,
    FROM_DOCS,
    first('Copilot'),
  ],
  gemini: [
    'What the Gemini CLI host cannot do:',
    ...COMMON,
    '  - Only exit code 2 refuses. Any other failure is a warning and the call goes ahead. The page does not say what a timeout does (the hook is set to 30 s).',
    '  - A project hook that changes is untrusted until you accept it in Gemini; phaseproof cannot do that for you.',
    '  - Gemini CLI is being replaced by Antigravity for unpaid-tier and Google One users.',
    HOOK_TIME,
    FROM_DOCS,
    first('Gemini'),
  ],
  antigravity: [
    'What the Antigravity CLI host cannot do:',
    ...COMMON,
    '  - The page documents a JSON refusal and no exit code, and says nothing about a crash or a timeout (the hook is set to 30 s). If either lets the call through, nothing stops it.',
    "  - Headless runs: the page says an action that needs approval it cannot get is soft-denied, the run continues and exits 0. It does not say what a hook's refusal does there.",
    HOOK_TIME,
    FROM_DOCS,
    first('Antigravity'),
  ],
  codex: [
    'What the Codex host cannot do:',
    '  - A file edit is refused before it happens. A shell command is reported after it ran; phaseproof does not undo it.',
    '  - A hook that times out, errors or cannot start lets the call through. A file written by an MCP tool is not seen.',
    '  - The stop nudge and the session note stay Claude Code features.',
    "Codex loads project hooks only for a trusted project, and only after you review them: open Codex in this folder, trust the project, then trust phaseproof's hooks with /hooks. phaseproof cannot do that for you, and never writes in ~/.codex; when you trust the project Codex itself records it in ~/.codex/config.toml, with the hook trust.",
    'Reviews are fetched by the script. Before the first one the owner runs phaseproof allow claude, or names another first reviewer in roles and allows that one. The claude provider ran once for real, on 2026-12-12, on a tiny docs review.',
  ],
};
