// The reviewers a project can send a phase to: the built in ones, and what a config may change.
export type Settings =
  | {
      readonly kind: 'http';
      readonly baseUrl: string;
      // The environment variable that holds the key, never the key.
      readonly keyEnv: string | null;
      readonly headers?: Readonly<Record<string, string>>;
      readonly maxChars?: number;
      readonly timeoutMs?: number;
    }
  | {
      readonly kind: 'command';
      readonly command: readonly string[];
      readonly input?: 'stdin' | 'arg';
      readonly maxChars?: number;
      readonly timeoutMs?: number;
    };

export type Provider = Settings & { readonly maxChars: number; readonly timeoutMs: number };

const HTTP_TIMEOUT_MS = 300_000;
const COMMAND_TIMEOUT_MS = 900_000;
const DEFAULT_MAX_CHARS = 400_000;

const http = (baseUrl: string, keyEnv: string | null, maxChars: number): Settings => ({
  kind: 'http',
  baseUrl,
  keyEnv,
  maxChars,
  timeoutMs: HTTP_TIMEOUT_MS,
});

const command = (args: readonly string[]): Settings => ({
  kind: 'command',
  command: args,
  input: 'stdin',
  maxChars: 600_000,
  timeoutMs: COMMAND_TIMEOUT_MS,
});

export const BUILTIN: Readonly<Record<string, Settings>> = {
  codex: command([
    'codex',
    'exec',
    '--sandbox',
    'read-only',
    '--skip-git-repo-check',
    '--ephemeral',
    '-m',
    '{model}',
    '-o',
    '{out}',
    '-',
  ]),
  ollama: http('http://localhost:11434/v1', null, 16_000),
  lmstudio: http('http://localhost:1234/v1', null, 16_000),
  openai: http('https://api.openai.com/v1', 'OPENAI_API_KEY', 400_000),
  deepseek: http('https://api.deepseek.com', 'DEEPSEEK_API_KEY', 200_000),
  gemini: http(
    'https://generativelanguage.googleapis.com/v1beta/openai',
    'GEMINI_API_KEY',
    1_000_000,
  ),
  openrouter: http('https://openrouter.ai/api/v1', 'OPENROUTER_API_KEY', 300_000),
  groq: http('https://api.groq.com/openai/v1', 'GROQ_API_KEY', 60_000),
  claude: command([
    'claude',
    '-p',
    '--model',
    '{model}',
    '--permission-mode',
    'plan',
    '--no-session-persistence',
  ]),
};

export const PROVIDER_FIELDS: Readonly<Record<string, readonly string[]>> = {
  http: ['kind', 'baseUrl', 'keyEnv', 'headers', 'maxChars', 'timeoutMs'],
  command: ['kind', 'command', 'input', 'maxChars', 'timeoutMs'],
};

export const withLimits = (settings: Settings): Provider => ({
  maxChars: DEFAULT_MAX_CHARS,
  timeoutMs: settings.kind === 'command' ? COMMAND_TIMEOUT_MS : HTTP_TIMEOUT_MS,
  ...settings,
});
