// Test tooling: the docker commands a browser step adds (build, create, cp, start -a, kill), laid over the fake of the whole simulation.
// The recorded inspect of a created browser container is tests/fixtures/browser-inspect.json.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectName } from '../src/sim/io';

const FIXTURE = fileURLToPath(new URL('./fixtures/browser-inspect.json', import.meta.url));
const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
const WRITTEN = [
  { name: 'composer', file: 'composer.png', verdict: 'written' },
  { name: 'heading', file: 'heading.png', verdict: 'written' },
];
export const output = (shots = WRITTEN) => ({
  'shots/index.json': JSON.stringify(shots),
  ...Object.fromEntries(
    shots.flatMap((s) => [
      [`shots/${s.file}`, Buffer.from(`png ${s.name}`)],
      ...(s.diff ? [[`shots/${s.diff}`, Buffer.from('diff')]] : []),
    ]),
  ),
  'results/shots-a-test/video.webm': Buffer.alloc(11000, 7),
});

// The recorded stack names its service "app", which Chromium opens over https; the browser tests use "web".
export const renameApp = ({ containers }) => {
  for (const c of containers) {
    if (c.Config.Labels['com.docker.compose.service'] === 'app')
      c.Config.Labels['com.docker.compose.service'] = 'web';
    c.Config.Env = c.Config.Env.map((e) => e.replace('app:3000', 'web:3000'));
  }
};

// base(args, options) is the fake of the rest; the result is a fake for a bench, and the state of the browser container.
export function browserFake(base, root, o = {}) {
  const project = projectName(root);
  const box = { made: false, name: null, args: null, refs: [], order: [], builds: [] };
  let built = false;
  const fn = (args, options) => {
    box.order.push(
      args[0] === 'compose'
        ? `compose ${args.find((a) => ['config', 'create', 'start', 'exec'].includes(a))}`
        : args[0],
    );
    const [a, b] = args;
    if (
      a === 'image' &&
      b === 'inspect' &&
      args[2] === '--format' &&
      args[4].startsWith('mcr.microsoft.com/playwright')
    )
      return o.absent ? { status: 1, stdout: '', stderr: 'no such image' } : ok('sha256:base');
    if (
      a === 'image' &&
      b === 'inspect' &&
      args[2] === '--format' &&
      args[4].endsWith('-browser:1.65.2')
    )
      return built ? ok('sha256:browserimg') : { status: 1, stdout: '', stderr: 'no such image' };
    if (a === 'build') {
      built = true;
      const dir = args.at(-1);
      box.builds.push({
        args,
        files: readdirSync(dir).sort(),
        dockerfile: readFileSync(join(dir, 'Dockerfile'), 'utf8'),
      });
      return ok();
    }
    if (a === 'create') {
      Object.assign(box, { made: true, name: args[2], args, created: (box.created ?? 0) + 1 });
      return ok('id-browser');
    }
    if (a === 'ps' && box.made) return ok(`${base(args).stdout}\nid-browser`.trim());
    if (a === 'inspect' && args.includes('id-browser')) {
      const rest = args.slice(1).filter((x) => x !== 'id-browser');
      const list = rest.length ? JSON.parse(base(['inspect', ...rest]).stdout) : [];
      const c = JSON.parse(readFileSync(FIXTURE, 'utf8').replaceAll('pp-sim-0281ab21', project));
      c.Name = `/${box.name}`;
      c.Mounts[0].Source = join(root, 'sim/browser');
      o.mutate?.(c);
      return ok(JSON.stringify([...list, c]));
    }
    if (a === 'cp' && args[1].startsWith(`${box.name}:`)) {
      if (o.cpOutFails) return { status: 1, stdout: '', stderr: 'no such container' };
      for (const [rel, bytes] of Object.entries(o.output?.(box) ?? output())) {
        mkdirSync(dirname(join(args[2], rel)), { recursive: true });
        writeFileSync(join(args[2], rel), bytes);
      }
      return ok();
    }
    if (a === 'cp') {
      box.refs = readdirSync(args[1].slice(0, -2)).sort();
      return ok();
    }
    if (a === 'start' && b === '-a') {
      box.started = true;
      box.startTimeout = options?.timeoutMs;
      if (o.cut) return Promise.resolve({ status: 137, stdout: '', stderr: '', cut: o.cut });
      if (o.hang)
        return new Promise((done) =>
          setTimeout(
            () => done({ status: 137, stdout: '', stderr: '', cut: 'timeout' }),
            options.timeoutMs,
          ),
        );
      // What docker does when it is stopped: the client dies and the container goes on.
      if (o.hangUntilAbort)
        return new Promise((done) =>
          o
            .signal()
            .addEventListener('abort', () => done({ status: 130, stdout: '', stderr: '' }), {
              once: true,
            }),
        );
      return Promise.resolve({
        status: o.exit ?? 0,
        stdout: 'running 1 test\n',
        stderr: o.exit ? 'Error: boom' : '',
      });
    }
    if (a === 'pull') {
      box.pulls = (box.pulls ?? 0) + 1;
      return new Promise((done) =>
        o
          .signal()
          .addEventListener(
            'abort',
            () => (o.note?.('pull aborted'), done({ status: 130, stdout: '', stderr: '' })),
            { once: true },
          ),
      );
    }
    if (a === 'kill') return ((box.killed = true), ok());
    if (a === 'rm' && (args.includes(box.name) || args.includes('id-browser'))) box.made = false;
    return base(args, options);
  };
  return { fn, box };
}
