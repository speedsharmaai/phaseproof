// Imports nothing: the website build loads this with plain Node.
const CHECKED = '2026-12-12';
const READ = '2026-12-13';

const CODEX_LEVEL = 'tested live';
const DOCS = 'built from the docs';

const NOT_YET = 'not supported yet';
const GATE =
  "a file edit by the tool's own file tools is refused before it happens; a shell command that writes a file is not seen";
const GATE_PORTED =
  'write gate and the owner-only guard, first review fetched by the script; no shell report, skills, stop nudge or session note';

type HostSupport = {
  readonly name: string;
  readonly level: string;
  readonly blocks: string;
  readonly ported: string;
  readonly cautions: string;
  readonly checked: string;
};

const ROWS: readonly HostSupport[] = [
  {
    name: 'Claude Code',
    level: 'tested live',
    blocks: 'yes: a file write is refused before it happens, a shell write is reported after',
    ported:
      'everything: write gate, shell report, stop nudge, session note, roles, skills and agents',
    cautions:
      'hooks run only while the plugin is enabled; a hook that errors lets the call through; the claude provider that fetches a review ran once for real (2026-12-12, a tiny docs review) and has had no wider use',
    checked: CHECKED,
  },
  {
    name: 'Codex CLI',
    level: CODEX_LEVEL,
    blocks: 'yes for file edits (refused before); a shell write is reported after',
    ported: 'write gate, shell report, skills, first review fetched by the script',
    cautions:
      "hooks load only for a trusted project and after you review them with /hooks; a hook that times out or errors lets the call through; no stop nudge or session note; a file written by an MCP tool is not seen; Codex's shell has no terminal, so an owner-only action run there by the short name is refused by the terminal rule as well as by the hook",
    checked: CHECKED,
  },
  {
    name: 'GitHub Copilot CLI',
    level: DOCS,
    blocks: `yes: ${GATE}`,
    ported: GATE_PORTED,
    cautions:
      "a hook that times out lets the call through, while one that crashes or exits non-zero refuses every call (including on a machine without phaseproof, because the config names this machine's path: do not commit it); Copilot also reads .claude/settings.json; the keys inside a file tool's arguments are not in its hook reference, `path`, `file_path`, `filePath` and `paths` are read; repository hooks need workspace admission and managed settings can block them, and then there is no gate; in a sandboxed session a hook may only read the folder its config was loaded from, so a command pointing at the plugin's folder can crash, and a crash refuses every call",
    checked: READ,
  },
  {
    name: 'Gemini CLI',
    level: DOCS,
    blocks: `yes: ${GATE}`,
    ported: GATE_PORTED,
    cautions:
      'any exit code but 2 is a warning and the call goes ahead; what a timeout does is not stated; a changed project hook must be accepted again by the user; replaced by Antigravity for unpaid-tier and Google One users',
    checked: READ,
  },
  {
    name: 'Antigravity CLI',
    level: DOCS,
    blocks: `yes: ${GATE}`,
    ported: GATE_PORTED,
    cautions:
      'the page documents the JSON answer and no exit code, and nothing about a crash or a timeout; headless runs are documented to exit 0 when an action is soft-denied for lack of approval, and the page says nothing about a hook refusal',
    checked: READ,
  },
  {
    name: 'Devin CLI',
    level: NOT_YET,
    blocks: 'would be yes (exit 2 or a block decision)',
    ported: 'nothing',
    cautions:
      'the reference prints no message for a file write and does not name the keys of its write, edit and apply_patch tools; one hook message pasted into an issue would settle it',
    checked: READ,
  },
  {
    name: 'Mistral Vibe',
    level: NOT_YET,
    blocks: 'unclear (a pre_tool hook can deny, per its docs)',
    ported: 'nothing',
    cautions:
      'its docs name the hook pre_tool and its 2.15.0 release notes call an experimental one before_tool, so which a real install reads is unclear; project hooks load for trusted folders only',
    checked: READ,
  },
  {
    name: 'Cursor',
    level: NOT_YET,
    blocks: 'unknown',
    ported: 'nothing',
    cautions: 'the hook docs redirect to other products and disagree with each other',
    checked: CHECKED,
  },
  {
    name: 'Windsurf',
    level: NOT_YET,
    blocks: 'unknown',
    ported: 'nothing',
    cautions: 'the hook docs redirect to another product and are unresolved',
    checked: CHECKED,
  },
  {
    name: 'Cline',
    level: NOT_YET,
    blocks: 'unknown',
    ported: 'nothing',
    cautions: 'two config formats disagree',
    checked: CHECKED,
  },
  {
    name: 'Roo Code',
    level: NOT_YET,
    blocks: 'unknown',
    ported: 'nothing',
    cautions: 'two config formats disagree',
    checked: CHECKED,
  },
  {
    name: 'opencode',
    level: NOT_YET,
    blocks: 'unknown',
    ported: 'nothing',
    cautions: 'an open bug in how its hooks see calls made by subagents',
    checked: CHECKED,
  },
  {
    name: 'Aider',
    level: 'advisory',
    blocks: 'no: it has no hook that can refuse a write, so a gate for it is not supported yet',
    ported: 'nothing',
    cautions: 'reviews and the gate run beside it; nothing stops a write',
    checked: CHECKED,
  },
];

export const hostsTable = (): HostSupport[] => ROWS.map((row) => ({ ...row }));

const KEYS: Readonly<Record<string, string>> = {
  'Claude Code': 'claude',
  'Codex CLI': 'codex',
  'GitHub Copilot CLI': 'copilot',
  'Gemini CLI': 'gemini',
  'Antigravity CLI': 'antigravity',
};

export const formatHosts = (
  rows: readonly HostSupport[],
  installed: readonly string[] = [],
): string => {
  const width = (key: 'name' | 'level'): number => Math.max(...rows.map((r) => r[key].length));
  return rows
    .flatMap((r) => {
      const mark = installed.includes(KEYS[r.name] ?? '') ? ' (installed here)' : '';
      return [
        `${r.name.padEnd(width('name'))}  ${r.level.padEnd(width('level'))}  blocks writes: ${r.blocks}${mark}`,
        `    ported: ${r.ported}`,
        `    watch for: ${r.cautions}`,
        `    checked ${r.checked}`,
      ];
    })
    .join('\n');
};
