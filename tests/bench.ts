// The simulation as a test holds it: a fake docker handed over as a value, one stopper that the
// runs and the test share, and the command line on top of both.
import { machineOf, runEnvOf, type Engine } from '../src/cli/io/engine';
import { main } from '../src/cli/io/main';
import type { DockerResult, FakeDocker, RunOptions } from '../src/sim';
import { createDocker, createStopper, type Docker, type Machine, type RunEnv } from '../src/sim/io';
import type { Stopper } from '../src/sim/io';

export type FakeCall = (
  args: readonly string[],
  options: RunOptions,
) => DockerResult | Promise<DockerResult>;

export type Told = { readonly code: number; readonly out: string; readonly err: string };

export type Bench = {
  readonly engine: Engine;
  readonly stopper: Stopper;
  readonly docker: (root: string, pinned?: string | null) => Docker;
  readonly machine: (root: string) => Machine;
  readonly env: (root: string) => RunEnv;
  // For a command that answers at once.
  readonly cli: (root: string, ...argv: readonly string[]) => Told;
  readonly cliAsync: (root: string, ...argv: readonly string[]) => Promise<Told>;
};

const dockerOf = (fake: FakeCall): FakeDocker => ({
  sync: (args) => {
    const answer = fake(args, {});
    if (answer instanceof Promise) throw new Error(`no answer at once: ${args.join(' ')}`);
    return answer;
  },
  run: fake,
});

type Heard = { readonly out: string[]; readonly err: string[] };

const heard = (): Heard => ({ out: [], err: [] });

const told = (code: number, { out, err }: Heard): Told => ({
  code,
  out: out.join('\n'),
  err: err.join('\n'),
});

const start = (engine: Engine, root: string, argv: readonly string[], into: Heard) =>
  main(argv, {
    root,
    engine,
    out: (text) => into.out.push(text),
    err: (text) => into.err.push(text),
  });

const commandsOn = (engine: Engine): Pick<Bench, 'cli' | 'cliAsync'> => ({
  cli: (root, ...argv) => {
    const into = heard();
    const code = start(engine, root, argv, into);
    if (code instanceof Promise) throw new Error(`${argv.join(' ')} does not answer at once`);
    return told(code, into);
  },
  cliAsync: async (root, ...argv) => {
    const into = heard();
    return told(await start(engine, root, argv, into), into);
  },
});

// With no fake, the docker on PATH.
export const benchOf = (fake: FakeCall | null = null, program: string | null = null): Bench => {
  const stopper = createStopper((code) => process.exit(code));
  const docker = (root: string, pinned: string | null = null): Docker =>
    createDocker({
      root,
      stopper,
      fake: fake && dockerOf(fake),
      pinned: pinned ?? program,
    });
  const engine: Engine = { stopper: () => stopper, docker };
  return {
    engine,
    stopper,
    docker,
    machine: (root) => machineOf(engine, root),
    env: (root) => runEnvOf(engine, root),
    ...commandsOn(engine),
  };
};
