// Test tooling: a `docker` that is a separate process, so a real spawn, a real SIGTERM and a real exit are in play. State lives in $FAKE_DOCKER_DIR:
// every call is appended to calls.log, and a "container" is a file in containers/. `compose create` takes FAKE_CREATE_MS, and on SIGTERM it waits
// one second and then still makes its container, as a daemon that has already accepted the request does.
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const dir = process.env.FAKE_DOCKER_DIR;
const args = process.argv.slice(2);
mkdirSync(`${dir}/containers`, { recursive: true });
const log = (line) => appendFileSync(`${dir}/calls.log`, `${line}\n`);
const made = (code) => {
  writeFileSync(`${dir}/containers/c1`, '');
  log('CONTAINER CREATED');
  process.exit(code);
};
log(args.join(' '));
// What a docker command does when Ctrl-C reaches it: it stops, with nothing on stdout.
process.on('SIGINT', () => process.exit(130));
const later = (name, fn) => setTimeout(fn, Number(process.env[name] ?? 0));
if (args[0] === 'version') process.stdout.write('24.0.2\n');
else if (args[0] === 'ps' && process.env.FAKE_LATE_OUT) {
  // Output that arrives after the program has exited, from a worker that holds the pipe.
  process.stdout.write('part1\n');
  spawn(process.execPath, ['-e', "setTimeout(() => process.stdout.write('part2\\n'), 2500)"], { stdio: ['ignore', 'inherit', 'inherit'] }).unref();
} else if (args[0] === 'ps') later('FAKE_PS_MS', () => process.stdout.write(readdirSync(`${dir}/containers`).map((f) => `${f}\n`).join('')));
else if (args[0] === 'rm') later('FAKE_RM_MS', () => args.forEach((id) => rmSync(`${dir}/containers/${id}`, { force: true })));
else if (args[0] === 'compose' && args.includes('config')) process.stdout.write(JSON.stringify({ services: { app: { ports: [{ target: 3000, published: '3000' }] }, door: { ports: [{ target: 3000 }] } } }));
else if (args[0] === 'compose' && args.includes('create')) {
  if (process.env.FAKE_GRANDCHILD) {
    // A launcher with a worker that ignores TERM and INT and holds our stdout, as Docker Desktop's docker does with its compose plugin.
    spawn(process.execPath, ['-e', `process.on('SIGTERM', () => {}); process.on('SIGINT', () => {}); require('fs').writeFileSync(${JSON.stringify(`${dir}/worker.pid`)}, String(process.pid)); setInterval(() => {}, 1000)`], { stdio: ['ignore', 'inherit', 'inherit'] }).unref();
  }
  // The daemon has the request: a Ctrl-C that reaches this program does not stop the create.
  process.removeAllListeners('SIGINT');
  process.on('SIGINT', () => log('create got SIGINT'));
  process.on('SIGTERM', () => {
    log('create got SIGTERM');
    setTimeout(() => made(143), 1000);
  });
  setTimeout(() => made(0), Number(process.env.FAKE_CREATE_MS ?? 4000));
  // Last: a test sends its signal as soon as it reads this line, so every handler has to be in place.
  log('create started');
}
