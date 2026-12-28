// The colours of the one line the owner reads in Claude Code's terminal.
type Env = Readonly<Record<string, string | undefined>>;

// Only the terminal draws them. The editor extensions and the other tools would show the codes.
const showsColour = (host: string, env: Env): boolean =>
  host === 'claude' &&
  env['CLAUDE_CODE_ENTRYPOINT'] === 'cli' &&
  !env['NO_COLOR'] &&
  env['TERM'] !== 'dumb';

const NAME = 'phaseproof:';
const REST = '. phaseproof did not touch any file.';

const brand = (text: string): string => `\u001b[1;32m${text}\u001b[22;39m`;
const warning = (text: string): string => `\u001b[33m${text}\u001b[39m`;

// The name in green, what happened in yellow, and what to do next as it was. These are the
// terminal's own colours, so they can be read on a light background too.
const coloured = (notice: string): string => {
  const end = notice.lastIndexOf(REST);
  if (!notice.startsWith(NAME) || end === -1) return notice;
  return `${brand(NAME)}${warning(notice.slice(NAME.length, end))}${notice.slice(end)}`;
};

export const colourNotice = (notice: string, host: string, env: Env): string =>
  showsColour(host, env) ? coloured(notice) : notice;
