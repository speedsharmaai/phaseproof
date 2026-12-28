// Test tooling: the docker commands a browser step adds (build, create, cp, start -a, kill), laid over the fake of the whole simulation.
// The recorded inspect of a created browser container is tests/fixtures/browser-inspect.json.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setField } from '../src/kernel';
import type { DockerResult, RunOptions } from '../src/sim';
import { projectName } from '../src/sim/io';
import type { FakeCall } from './bench';
import { isList, parsed } from './helpers';
import { isContainer, type Container, type Stack } from './sim-fake';

const FIXTURE = fileURLToPath(new URL('./fixtures/browser-inspect.json', import.meta.url));
const ok = (stdout = ''): DockerResult => ({ status: 0, stdout, stderr: '' });

export type Shot = Readonly<{ name: string; file: string; verdict: string; diff?: string }>;

export type Output = Readonly<Record<string, string | Buffer>>;

const WRITTEN: readonly Shot[] = [
  { name: 'composer', file: 'composer.png', verdict: 'written' },
  { name: 'heading', file: 'heading.png', verdict: 'written' },
];
const imagesOf = (shot: Shot): Output => ({
  [`shots/${shot.file}`]: Buffer.from(`png ${shot.name}`),
  ...(shot.diff ? { [`shots/${shot.diff}`]: Buffer.from('diff') } : {}),
});

export const output = (shots: readonly Shot[] = WRITTEN): Output => ({
  'shots/index.json': JSON.stringify(shots),
  ...Object.fromEntries(shots.flatMap((shot) => Object.entries(imagesOf(shot)))),
  'results/shots-a-test/video.webm': Buffer.alloc(11000, 7),
});

// The recorded stack names its service "app", which Chromium opens over https; the browser tests use "web".
export const renameApp = ({ containers }: Stack): void => {
  for (const c of containers) {
    if (c.Config.Labels['com.docker.compose.service'] === 'app')
      setField(c.Config.Labels, 'com.docker.compose.service', 'web');
    setField(
      c.Config,
      'Env',
      c.Config.Env.map((e) => e.replace('app:3000', 'web:3000')),
    );
  }
};

type Build = Readonly<{ args: readonly string[]; files: string[]; dockerfile: string }>;

export type Box = {
  made: boolean;
  name: string | null;
  args: readonly string[];
  // Not there until a container was made.
  created?: number;
  refs: string[];
  readonly order: string[];
  readonly builds: Build[];
  started?: boolean;
  startTimeout?: number | undefined;
  pulls?: number;
  killed?: boolean;
};

export type BrowserOptions = {
  readonly absent?: boolean;
  readonly cpOutFails?: boolean;
  readonly cut?: NonNullable<DockerResult['cut']>;
  readonly exit?: number;
  readonly hang?: boolean;
  readonly hangUntilAbort?: boolean;
  readonly signal?: () => AbortSignal;
  readonly note?: (text: string) => void;
  readonly mutate?: (container: Container) => unknown;
  readonly output?: (box: Box) => Output;
};

const isContainers = (value: unknown): value is Container[] =>
  isList(value) && value.every(isContainer);

// Settles when the run is stopped, as docker's own client does.
const onceStopped = (signal: BrowserOptions['signal'], note = (): void => {}) =>
  new Promise<DockerResult>((done, fail) => {
    if (!signal) return fail(new Error('this fake was given no signal'));
    signal().addEventListener(
      'abort',
      () => {
        note();
        done({ status: 130, stdout: '', stderr: '' });
      },
      { once: true },
    );
  });

// base(args, options) is the fake of the rest; the result is a fake for a bench, and the state of the browser container.
export function browserFake(
  base: (args: readonly string[], options?: RunOptions) => DockerResult,
  root: string,
  o: BrowserOptions = {},
): { readonly fn: FakeCall; readonly box: Box } {
  const project = projectName(root);
  const box: Box = {
    made: false,
    name: null,
    args: [],
    refs: [],
    order: [],
    builds: [],
  };
  const fn: FakeCall = (args, options) => {
    box.order.push(
      args[0] === 'compose'
        ? `compose ${args.find((a) => ['config', 'create', 'start', 'exec'].includes(a))}`
        : `${args[0]}`,
    );
    const [a, b, third = '', , fifth = ''] = args;
    if (
      a === 'image' &&
      b === 'inspect' &&
      args[2] === '--format' &&
      fifth.startsWith('mcr.microsoft.com/playwright')
    )
      return o.absent ? { status: 1, stdout: '', stderr: 'no such image' } : ok('sha256:base');
    if (
      a === 'image' &&
      b === 'inspect' &&
      args[2] === '--format' &&
      fifth.endsWith('-browser:1.65.2')
    )
      return box.builds.length
        ? ok('sha256:browserimg')
        : { status: 1, stdout: '', stderr: 'no such image' };
    if (a === 'build') {
      const dir = `${args.at(-1)}`;
      box.builds.push({
        args,
        files: readdirSync(dir).sort(),
        dockerfile: readFileSync(join(dir, 'Dockerfile'), 'utf8'),
      });
      return ok();
    }
    if (a === 'create') {
      setField(box, 'made', true);
      setField(box, 'name', third);
      setField(box, 'args', args);
      setField(box, 'created', (box.created ?? 0) + 1);
      return ok('id-browser');
    }
    if (a === 'ps' && box.made) return ok(`${base(args).stdout}\nid-browser`.trim());
    if (a === 'inspect' && args.includes('id-browser')) {
      const rest = args.slice(1).filter((x) => x !== 'id-browser');
      const list = rest.length ? parsed(base(['inspect', ...rest]).stdout, isContainers) : [];
      const fixture = readFileSync(FIXTURE, 'utf8').replaceAll('pp-sim-0281ab21', project);
      const c = parsed(fixture, isContainer);
      const [mount] = c.Mounts;
      if (!mount) throw new Error(`${FIXTURE} has no mount`);
      setField(c, 'Name', `/${box.name}`);
      setField(mount, 'Source', join(root, 'sim/browser'));
      o.mutate?.(c);
      return ok(JSON.stringify([...list, c]));
    }
    if (a === 'cp' && b?.startsWith(`${box.name}:`)) {
      if (o.cpOutFails) return { status: 1, stdout: '', stderr: 'no such container' };
      for (const [rel, bytes] of Object.entries(o.output?.(box) ?? output())) {
        mkdirSync(dirname(join(third, rel)), { recursive: true });
        writeFileSync(join(third, rel), bytes);
      }
      return ok();
    }
    if (a === 'cp') {
      setField(box, 'refs', readdirSync(`${b}`.slice(0, -2)).sort());
      return ok();
    }
    if (a === 'start' && b === '-a') {
      setField(box, 'started', true);
      setField(box, 'startTimeout', options?.timeoutMs);
      if (o.cut) return Promise.resolve({ status: 137, stdout: '', stderr: '', cut: o.cut });
      if (o.hang)
        return new Promise((done) =>
          setTimeout(
            () => done({ status: 137, stdout: '', stderr: '', cut: 'timeout' }),
            options?.timeoutMs,
          ),
        );
      // What docker does when it is stopped: the client dies and the container goes on.
      if (o.hangUntilAbort) return onceStopped(o.signal);
      return Promise.resolve({
        status: o.exit ?? 0,
        stdout: 'running 1 test\n',
        stderr: o.exit ? 'Error: boom' : '',
      });
    }
    if (a === 'pull') {
      setField(box, 'pulls', (box.pulls ?? 0) + 1);
      return onceStopped(o.signal, () => o.note?.('pull aborted'));
    }
    if (a === 'kill') return (setField(box, 'killed', true), ok());
    if (a === 'rm' && (args.includes(`${box.name}`) || args.includes('id-browser')))
      setField(box, 'made', false);
    return base(args, options);
  };
  return { fn, box };
}
