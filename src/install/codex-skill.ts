// Claude Code's skills, reworded for a tool with no agents, and the section added to AGENTS.md.
const BEGIN = '<!-- phaseproof:begin -->';
const END = '<!-- phaseproof:end -->';

export const agentsSection = (): string =>
  [
    BEGIN,
    '## phaseproof',
    '',
    'This project is held to a plan by phaseproof. Code files stay closed until the owner approves the phase; a hook refuses the write.',
    '',
    '- When a write is refused, `phaseproof status` shows what the phase is waiting on. Skills: $phaseproof-phase, $phaseproof-build, $phaseproof-quick, $phaseproof-status, $phaseproof-doctor.',
    '- Reviews are fetched by the script: run `phaseproof review docs` or `phaseproof review code`. Never write a file in `.phaseproof/reviews/`.',
    '- Only the owner approves, by typing `phaseproof approve NN` in their own terminal. Do not run it, and do not edit `.codex/hooks.json`.',
    END,
  ].join('\n');

const NOTE = [
  '',
  'This skill was written for a tool with separate agents. Here there are none: where it says to send an agent or a role, do that work in this session. The docs review and the code review are never yours: run `phaseproof review docs` or `phaseproof review code`, and read what it prints. `phaseproof approve`, `allow`, `install` and `uninstall` are typed by the owner in their own terminal; ask for them and wait.',
  '',
].join('\n');

const reword = (text: string, templates: string): string => {
  return text
    .replace(/^!`[^`\n]*`[ \t]*$/gm, '')
    .replaceAll('node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs"', 'phaseproof')
    .replaceAll('${CLAUDE_PLUGIN_ROOT}/templates/', `${templates}/`)
    .replace(
      /Save its reply verbatim to `\.phaseproof\/reviews\/phase-NN-(docs|code)\.md`(?: with the Write tool[^.]*)?\./g,
      (_, kind: string) =>
        `Run \`phaseproof review ${kind}\`; the script fetches the reply and saves it, and you never write a file in \`.phaseproof/reviews/\`.`,
    )
    .replaceAll(' without `--outside-only`', '')
    .replaceAll(' --outside-only', '')
    .replace(/\/phaseproof:(approve|allow|stack)\b/g, 'phaseproof $1')
    .replace(/\/phaseproof:([a-z]+)\b/g, '$$phaseproof-$1')
    .replace(/`phaseproof:([a-z-]+)`/g, 'the $1 role')
    .replace(/\bphaseproof:([a-z-]+)\b/g, 'the $1 role')
    .replaceAll(' right after the Claude review is saved', '')
    .replaceAll(' (or `review code` when the first entry names a provider)', '')
    .replaceAll(' (or `review docs` when the first entry names a provider)', '')
    .replace(
      /from the Claude reviewer or a required outside reviewer/g,
      'from the reviewer or a required outside reviewer',
    )
    .replaceAll('Send the ', 'Hand the ');
};

const fieldOf = (header: string, key: string): string | undefined =>
  new RegExp(`^${key}:\\s*(.*)$`, 'm').exec(header)?.[1]?.trim();

export type CodexSkill = { readonly name: string; readonly text: string };

export const codexSkill = (source: string, templates: string): CodexSkill | null => {
  const parts = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source.replace(/\r\n?/g, '\n'));
  if (!parts) return null;
  const [, header = '', body = ''] = parts;
  const name = fieldOf(header, 'name');
  const description = fieldOf(header, 'description')
    ?.replace(/\/phaseproof:(approve|allow|stack)\b/g, 'phaseproof $1')
    .replace(/\/phaseproof:([a-z]+)\b/g, '$$phaseproof-$1');
  if (!name || !description) return null;
  const text = `---\nname: phaseproof-${name}\ndescription: ${description}\n---\n${NOTE}${reword(body, templates)}`;
  return { name: `phaseproof-${name}`, text };
};
