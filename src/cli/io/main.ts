// The command line: which command runs, who may run it, and what is printed when it is done.
import { Refusal } from '../../closing';
import { onlineSim } from '../../gate';
import { phrase } from '../../hosts';
import { hostsOther } from '../../phase/io';
import type { OnlineIo } from '../../sim/io';
import { message, type Outcome } from '../outcome';
import { USAGE } from '../usage';
import { COMMANDS } from './commands';
import type { Command, Context } from './context';
import type { Engine } from './engine';

const OWNER_COMMANDS = new Set(['approve', 'allow', 'install', 'uninstall']);

const hasTerminal = (): boolean => Boolean(process.stdin.isTTY && process.stdout.isTTY);

export type MainOptions = OnlineIo & {
  readonly root?: string;
  // Where the command was started, when `root` was found above it.
  readonly folder?: string;
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
  readonly engine: Engine;
  // The command as the owner types it, which keeps the owner's rule about a terminal.
  readonly shortName?: boolean;
};

type Printers = { readonly out: (text: string) => void; readonly err: (text: string) => void };

// Another tool's user reads Claude Code's skill names as commands.
const printersFor = (isShort: boolean, { out, err }: Printers): Printers =>
  isShort ? { out: (text) => out(phrase(text)), err: (text) => err(phrase(text)) } : { out, err };

const ownerOnly = (what: string): string =>
  message(
    `${what} belongs to the owner and needs a terminal. Type it yourself in a terminal window; it does not run from a script, a pipe or an agent's shell.`,
  );

const onlineRefusal = (sub: string): string =>
  message(
    `sim ${sub} --online belongs to the owner and needs a terminal. It sends real requests with real keys: type it yourself in a terminal window; it does not run from a script, a pipe or an agent's shell.`,
  );

const finish = (outcome: Outcome, { out, err }: Printers): number => {
  if (outcome.out !== undefined) out(outcome.out);
  if (outcome.err !== undefined) err(outcome.err);
  return outcome.code ?? 0;
};

const failed = (error: unknown, { err }: Printers): number => {
  const isPhaseNumber = error instanceof Error && error.message.startsWith('not a phase number');
  if (!(error instanceof Refusal) && !isPhaseNumber) throw error;
  err(message(error instanceof Error ? error.message : ''));
  return 1;
};

type Ready = { readonly root: string; readonly context: Context; readonly printers: Printers };

const runCommand = (
  cmd: Command,
  args: readonly string[],
  { root, context, printers }: Ready,
): number | Promise<number> => {
  try {
    const done = cmd(root, args, context);
    if (done instanceof Promise) {
      return done.then(
        (outcome) => finish(outcome, printers),
        (error: unknown) => failed(error, printers),
      );
    }
    return finish(done, printers);
  } catch (error) {
    return failed(error, printers);
  }
};

type Line = { readonly name: string; readonly args: readonly string[]; readonly isOnline: boolean };

// The reason a command may not run here, before it is started.
const barred = ({ name, args, isOnline }: Line, options: MainOptions): string | null => {
  const { shortName = false, terminal = hasTerminal } = options;
  if (isOnline && !hasTerminal()) return onlineRefusal(`${args[0]}`);
  return shortName && OWNER_COMMANDS.has(name) && !terminal() ? ownerOnly(name) : null;
};

// Going online asks for the real terminal, whatever the caller says about it.
const ioFor = (
  isOnline: boolean,
  { terminal = hasTerminal, env, confirm }: MainOptions,
): OnlineIo => {
  if (isOnline) return { terminal: hasTerminal };
  const given = {
    ...(env === undefined ? {} : { env }),
    ...(confirm === undefined ? {} : { confirm }),
  };
  return { ...given, terminal };
};

const usage = (name: string | undefined, { out, err }: Printers): number => {
  (name ? err : out)(USAGE);
  return name ? 2 : 0;
};

export const main = (argv: readonly string[], options: MainOptions): number | Promise<number> => {
  const { root = process.cwd(), out, err, engine, shortName = false } = options;
  const [name, ...args] = argv;
  const printers = printersFor(shortName || hostsOther(root), { out, err });
  const isKnown = name !== undefined && Object.hasOwn(COMMANDS, name);
  const cmd = isKnown ? COMMANDS[name] : undefined;
  if (!cmd) return usage(name, printers);
  const isOnline = onlineSim(`${name}`, args);
  const why = barred({ name: `${name}`, args, isOnline }, options);
  if (why !== null) {
    printers.err(why);
    return 1;
  }
  const context = {
    engine,
    folder: options.folder,
    say: printers.out,
    progress: printers.err,
    io: ioFor(isOnline, options),
  };
  return runCommand(cmd, args, { root, context, printers });
};
