export const REPO = 'https://github.com/speedsharmaai/phaseproof';

export const CLAUDE_COMMANDS = ['claude plugin marketplace add speedsharmaai/phaseproof &&', 'claude plugin install phaseproof@phaseproof'];

// Runnable as pasted: the places where a command goes on to the next line are written out for the shell.
export const CODEX_COMMANDS = [
  `git clone ${REPO} \\\n  ~/phaseproof`,
  'mkdir -p ~/.local/bin',
  'ln -s ~/phaseproof/bin/phaseproof.mjs ~/.local/bin/phaseproof',
  'cd your-project &&\nphaseproof init --check "npm test" \\\n  && phaseproof install codex \\\n  && phaseproof allow claude',
];

export const shellText = (commands: string[]) => commands.join('\n');

// On a phone the clone command wraps by itself, so its written line break is left out there.
export const displayParts = (command: string) => (command.startsWith('git clone') ? command.split(' \\\n  ') : [command]);

// Browsers do not break an address after a slash, so the place the design breaks it is marked.
export const breakPieces = (part: string) => part.split(/(?<=github\.com\/)/);
