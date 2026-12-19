// Test tooling: a `docker` that is a separate process, so a real spawn, a real SIGTERM and a real exit are in play. State lives in $FAKE_DOCKER_DIR:
// every call is appended to calls.log, and a "container" is a file in containers/. `compose create` takes FAKE_CREATE_MS, and on SIGTERM it waits
// one second and then still makes its container, as a daemon that has already accepted the request does.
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
if (args[0] === 'version') process.stdout.write('24.0.2\n');
else if (args[0] === 'ps') process.stdout.write(readdirSync(`${dir}/containers`).map((f) => `${f}\n`).join(''));
else if (args[0] === 'rm') for (const id of args) rmSync(`${dir}/containers/${id}`, { force: true });
else if (args[0] === 'compose' && args.includes('config')) process.stdout.write(JSON.stringify({ services: { app: { ports: [{ target: 3000, published: '3000' }] }, door: { ports: [{ target: 3000 }] } } }));
else if (args[0] === 'compose' && args.includes('create')) {
  log('create started');
  process.on('SIGTERM', () => {
    log('create got SIGTERM');
    setTimeout(() => made(143), 1000);
  });
  setTimeout(() => made(0), Number(process.env.FAKE_CREATE_MS ?? 4000));
}
