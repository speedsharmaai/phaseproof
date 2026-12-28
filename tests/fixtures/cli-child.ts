// Test tooling: the real command (main) in its own process, with the fake docker of the sim tests in place of docker, so a test can send it real
// signals. Every docker call is appended to <root>/docker.log; `compose create` takes <createMs> and still finishes after a signal, as a real one
// does; a request to the door takes <doorMs>. node cli-child.mjs (the built copy) <root> <createMs> <doorMs> <command...>
import { appendFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { main } from '../../src/cli/io/main';
import { benchOf } from '../bench';
import { projectName } from '../../src/sim/io';
import { fakeDocker } from '../sim-fake';
import { browserFake, renameApp } from '../sim-browser-fake';
import { setField, textValue } from '../../src/kernel';
import { must, portOf } from '../guards';

const [first, createMs, doorMs, ...argv] = process.argv.slice(2);
const root = textValue(first);
const log = (line: string) => appendFileSync(join(root, 'docker.log'), `${line}\n`);
const server = createServer((_req, res) => {
  log('DOOR');
  setTimeout(
    () => res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}'),
    Number(doorMs),
  );
});
await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
const base = fakeDocker({
  project: projectName(root),
  mutate: process.env['FAKE_BROWSER'] ? renameApp : undefined,
  afterStart: ({ containers }) => {
    const door = must(
      containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'door'),
    );
    setField(door.NetworkSettings, 'Ports', {
      '3000/tcp': [{ HostIp: '127.0.0.1', HostPort: String(portOf(server)) }],
    });
  },
});
// FAKE_BROWSER=container: the browser's docker commands too, with a `start -a` that ends only when the run is stopped.
const signal = () => bench.stopper.signal();
const more =
  process.env['FAKE_BROWSER'] === 'container'
    ? browserFake(base.fn, root, { signal, hangUntilAbort: true }).fn
    : process.env['FAKE_BROWSER'] === 'pull'
      ? browserFake(base.fn, root, { signal, absent: true, note: log }).fn
      : base.fn;
const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
const build = { context: root, dockerfile: 'Dockerfile' };
const sent: string[] = [];
const bench = benchOf((args, options) => {
  const line = args.join(' ');
  log(line);
  // Ctrl-C landing while the end-of-run cleanup runs without yielding: the signal is queued until the main path next yields.
  if (process.env['SELF_SIGINT_ON_RM'] && !sent.length && line.startsWith('rm -f -v id-')) {
    sent.push(line);
    process.kill(process.pid, 'SIGINT');
  }
  if (args[0] === 'compose' && args.includes('config'))
    return ok(
      JSON.stringify({
        services: {
          app: { build, ports: [{ target: 3000, published: '3000' }] },
          payments: { build },
          door: { ports: [{ target: 3000 }] },
        },
      }),
    );
  if (args[0] === 'compose' && args.includes('exec'))
    return args.includes('slow')
      ? new Promise((done) =>
          setTimeout(() => done({ status: 1, stdout: '', stderr: 'killed' }), 2500),
        )
      : ok('');
  if (args[0] === 'compose' && args.includes('create'))
    return new Promise((done) =>
      setTimeout(() => (log('create settled'), done(base.fn(args))), Number(createMs)),
    );
  return more(args, options);
});
setField(
  process,
  'exitCode',
  await main(argv, {
    root,
    engine: bench.engine,
    out: (s) => console.log(s),
    err: (s) => console.error(s),
  }),
);
server.close();
