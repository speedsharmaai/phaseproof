// node tests/e2e/compare-timing.ts [--runs 5] [--bust]
// Makes a prepared copy of examples/orders with the rounding patch and --changes order-total, removes every image the
// simulation built, then times `phaseproof sim compare` and times it again without removing images. --bust also
// changes the Dockerfile so no cached build layer can be reused. Needs Docker, and DOCKER_CONFIG if the keychain helper hangs.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { clean, prepare } from './prepare-example.mjs';

const SCRIPT = fileURLToPath(new URL('../../scripts/phaseproof.mjs', import.meta.url));
const BASE_IMAGES = [
  'mongo:7.0.25',
  'redis:7.4.12-alpine',
  'redpandadata/redpanda:v24.3.18',
  'wiremock/wiremock:3.13.2',
  'nginx:1.30.9-alpine3.24-slim',
  'curlimages/curl:8.24.0',
  'node:22.23.4-alpine',
];

// Loaded by address, because the types are checked before anything is built.
const built: unknown = await import(
  new URL('../../.build/tests/e2e/project-name.mjs', import.meta.url).href
).catch((): null => null);
const projectName = (root: string): string => {
  const isBuilt = typeof built === 'object' && built !== null && 'projectName' in built;
  if (!isBuilt || typeof built.projectName !== 'function') {
    throw new Error('Build the tests first: node tooling/build.ts');
  }
  return String(built.projectName(root));
};

const docker = (...args: string[]) => spawnSync('docker', args, { encoding: 'utf8' });
const at = process.argv.indexOf('--runs');
const runs = at === -1 ? 5 : Number(process.argv[at + 1]);

for (const image of BASE_IMAGES)
  console.log(
    `base image ${image}: ${docker('image', 'inspect', image).status === 0 ? 'already pulled' : 'NOT pulled, the first run pulls it'}`,
  );
const dir = prepare('orders', {
  patch: 'planted/rounding.patch',
  changes: 'order-total',
  bust: process.argv.includes('--bust'),
});
const project = projectName(dir);
const images = () =>
  docker('image', 'ls', '--format', '{{.Repository}}:{{.Tag}}')
    .stdout.split('\n')
    .filter((name) => name.startsWith(`${project}-`));
try {
  const gone = images();
  if (gone.length) docker('rmi', '-f', ...gone);
  console.log(
    `prepared ${dir}; removed ${gone.length} built images of ${project}; ${images().length} left`,
  );
  for (const i of Array.from({ length: runs }, (_, run) => run + 1)) {
    const t0 = Date.now();
    const r = spawnSync(process.execPath, [SCRIPT, 'sim', 'compare'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 1800000,
    });
    const seconds = Math.round((Date.now() - t0) / 1000);
    const total = /^(\d+) changed, (\d+) unchanged, (\d+) noisy, (\d+) failed/m.exec(r.stdout);
    const changed = r.stdout.split('\n').filter((l) => /: changed/.test(l));
    console.log(
      `run ${i}: ${seconds} s, exit ${r.status}, ${total ? `${total[1]} changed, ${total[2]} unchanged, ${total[3]} noisy, ${total[4]} failed` : `no result: ${(r.stderr || r.stdout).trim().split('\n').pop()}`}; ${changed.join(' | ')}`,
    );
  }
  console.log(
    `worktrees: ${spawnSync('git', ['worktree', 'list'], { cwd: dir, encoding: 'utf8' }).stdout.trim().split('\n').length} (1 is clean); containers left: ${docker('ps', '-a', '-q', '--filter', `label=com.docker.compose.project=${project}`).stdout.split('\n').filter(Boolean).length}`,
  );
} finally {
  const left = images();
  if (left.length) docker('rmi', '-f', ...left);
  clean(dir);
}
