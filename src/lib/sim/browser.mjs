import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statfsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DockerError, dockerRun, dockerSync, runProgram, tail } from './docker.mjs';
import { doorSpec, projectName, sealedNetwork } from './compose.mjs';
import { SimRefusal, judgeNow } from './run.mjs';
import { ManifestError, loadManifest } from './manifest.mjs';
import { collect, EvidenceError, hashFile } from './evidence.mjs';
import { on, settle, track } from './signals.mjs';
import { ppPath } from '../project.mjs';

export class BrowserFail extends Error {
  constructor(why, message) {
    super(message);
    this.why = why;
  }
}

// One Playwright release, one image, pinned by version and by the digest of its multi-arch index (the same bytes for arm64 and amd64 machines).
export const PINNED = {
  '1.65.2': { tag: 'v1.65.2-noble', digest: 'sha256:d25b33f3d4d72b7cdc149823ebe8ced8df5d9cd2ceb543cfc92e1bfac071d2e5', size: 'about 1 GB to download and about 3.6 GB on disk' },
};
export const BROWSER_DIR = 'sim/browser';
export const DEFAULT_SECONDS = 180;
const DEFAULT_VIEWPORTS = { desktop: { width: 1280, height: 720 } };
const MAX_JSON = 1024 * 1024;
const MAX_LOG = 4 * 1024 * 1024;

export const imageRef = (version) => `mcr.microsoft.com/playwright:${PINNED[version].tag}@${PINNED[version].digest}`;

export function browserSpec(manifest) {
  const b = manifest.browser;
  if (!b) return null;
  const viewports = b.viewports ?? DEFAULT_VIEWPORTS;
  return { version: b.playwright, mode: b.mode ?? 'container', app: b.app, viewports, first: Object.keys(viewports)[0], command: b.command, seconds: b.timeoutSeconds ?? DEFAULT_SECONDS };
}

export const usesBrowser = (scenarios) => scenarios.some((s) => [...s.scenario.steps, ...(s.scenario.cleanup ?? [])].some((x) => x.kind === 'browser'));

function readSmallJson(path, what) {
  let text;
  try {
    if (lstatSync(path).size > MAX_JSON) throw new BrowserFail('files', `${what} is larger than 1 MB`);
    text = readFileSync(path, 'utf8');
  } catch (e) {
    if (e instanceof BrowserFail) throw e;
    throw new BrowserFail('files', `${what} was not found`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new BrowserFail('files', `${what} is not valid JSON`);
  }
}

// The Playwright in the test files and the one the image carries must be the same release, or the browser does not launch. Checked before any docker call.
export function checkFiles(root, spec) {
  if (!Object.hasOwn(PINNED, spec.version)) throw new BrowserFail('version', `sim.json pins Playwright ${spec.version}, and this phaseproof knows the image for ${Object.keys(PINNED).join(', ')} only`);
  const dir = join(root, BROWSER_DIR);
  if (existsSync(join(dir, 'node_modules'))) throw new BrowserFail('files', `${BROWSER_DIR}/node_modules exists. The browser image installs its own packages from the lockfile, and a folder from this machine would hide them: remove it`);
  const pkg = readSmallJson(join(dir, 'package.json'), `${BROWSER_DIR}/package.json`);
  const asked = pkg?.devDependencies?.['@playwright/test'] ?? pkg?.dependencies?.['@playwright/test'];
  if (asked !== spec.version) throw new BrowserFail('version', `${BROWSER_DIR}/package.json asks for @playwright/test ${asked ?? 'nothing'}, but sim.json pins Playwright ${spec.version} (image ${PINNED[spec.version].tag}). Use exactly ${spec.version} in both`);
  const lock = readSmallJson(join(dir, 'package-lock.json'), `${BROWSER_DIR}/package-lock.json`);
  const locked = lock?.packages?.['node_modules/@playwright/test']?.version;
  if (locked !== spec.version) throw new BrowserFail('version', `${BROWSER_DIR}/package-lock.json locks @playwright/test ${locked ?? 'nothing'}, not ${spec.version}. Run npm install --package-lock-only in ${BROWSER_DIR}`);
}

export const imagePresent = (root, ref) => dockerSync(root, ['image', 'inspect', '--format', '{{.Id}}', ref]).status === 0;
const notHere = (spec) => `the browser image ${imageRef(spec.version)} is not on this machine (${PINNED[spec.version].size}). Pull it once with phaseproof sim pull-browser: that is a download of this size, and the owner decides`;

export function freeGigabytes(path) {
  try {
    const s = statfsSync(path);
    return Math.floor((s.bavail * s.bsize) / 1024 ** 3);
  } catch {
    return null;
  }
}

export async function pullBrowser(root, spec, out) {
  const ref = imageRef(spec.version);
  if (imagePresent(root, ref)) return out(`the browser image is already here: ${ref}`);
  const free = freeGigabytes(root);
  out(`pulling ${ref}: ${PINNED[spec.version].size}${free === null ? '' : `, and ${free} GB are free here`}`);
  // Registered with the signal registry like the probe's pull in simUp: Ctrl-C or a closed terminal stops the docker group, and the process exits 130.
  const undo = on('abort', () => {});
  let r;
  try {
    r = await settle(dockerRun(root, ['pull', ref], { timeout: 3600000 }));
  } finally {
    undo();
  }
  if (r.status !== 0) throw new BrowserFail('pull', `could not pull ${ref}: ${tail(r.stderr, 3)}`);
  out(`pulled ${ref}`);
}

// Built with the network on, before anything is sealed, like every image of the simulation. The result is the base image plus the packages the lockfile names.
export async function buildImage(root, spec, project) {
  const base = imageRef(spec.version);
  if (!imagePresent(root, base)) throw new BrowserFail('image', notHere(spec));
  mkdirSync(ppPath(root, 'cache'), { recursive: true });
  const context = mkdtempSync(join(ppPath(root, 'cache'), 'browser-build-'));
  const name = `${project}-browser:${spec.version}`;
  try {
    for (const f of ['package.json', 'package-lock.json']) copyFileSync(join(root, BROWSER_DIR, f), join(context, f));
    writeFileSync(join(context, 'Dockerfile'), `FROM ${base}\nWORKDIR /work\nCOPY package.json package-lock.json ./\nRUN npm ci --ignore-scripts --no-audit --no-fund && mkdir -p /out/refs /out/shots && chmod -R 777 /out\n`);
    const built = await dockerRun(root, ['build', '--pull=false', '-t', name, context], { timeout: 1200000 });
    if (built.status !== 0) throw new BrowserFail('build', `the browser image could not be built from ${BROWSER_DIR}/package-lock.json:\n${tail(`${built.stdout}\n${built.stderr}`, 12)}`);
  } finally {
    rmSync(context, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  const id = dockerSync(root, ['image', 'inspect', '--format', '{{.Id}}', name]);
  if (id.status !== 0 || !id.stdout.trim()) throw new BrowserFail('build', 'the browser image was built but docker cannot show its id');
  return { ref: base, name, id: id.stdout.trim() };
}

// The references of an earlier run, checked against the hashes in its record before they go anywhere. A reference from the other mode is refused.
export function referencesFor(refs, mode, scenario, step, into) {
  if (!refs) return 0;
  if (refs.record.browser?.mode !== mode) throw new BrowserFail('references', `the reference screenshots were made in ${refs.record.browser?.mode ?? 'another'} mode and this run is ${mode}: they are never compared with each other`);
  let n = 0;
  mkdirSync(into, { recursive: true });
  for (const e of refs.record.evidence ?? []) {
    if (e.kind !== 'screenshot' || e.scenario !== scenario || e.step !== step) continue;
    const from = join(refs.dir, 'evidence', e.file);
    let ok = false;
    try {
      ok = hashFile(from) === e.sha256;
    } catch {
      ok = false;
    }
    if (!ok) throw new BrowserFail('references', `the reference screenshot ${e.name} of ${scenario} is missing or no longer matches the hash in its record, so it was changed after that run. Run it again`);
    copyFileSync(from, join(into, `${e.name}.png`));
    n++;
  }
  return n;
}

const must = (root, args) => {
  const r = dockerSync(root, args);
  if (r.status !== 0) throw new BrowserFail('docker', `docker ${args[0]} did not finish (exit ${r.status}): ${tail(r.stderr, 2)}`);
  return r;
};

// The seal check reads every container of the project, this one included. On top of it: the one mount is the test files, read-only.
export function mountProblem(container) {
  const mounts = container.Mounts ?? [];
  if (mounts.length !== 1) return `the browser container must have exactly one mount, the test files, and has ${mounts.length}`;
  if (mounts[0].Type !== 'bind' || mounts[0].Destination !== '/work/tests' || mounts[0].RW !== false) return 'the sim/browser mount must be read-only, a bind of the test files at /work/tests';
  return null;
}

function sealOrFail(ctx, project, name, when) {
  const seal = judgeNow(ctx.root, project, doorSpec(ctx.manifest.door));
  const why = seal.reasons.map((r) => `${r.container ? `${r.container}: ` : ''}${r.reason}`);
  const mine = seal.raw.find((c) => c.Name === `/${name}`);
  const mount = mine ? mountProblem(mine) : `the browser container ${name} is not among the containers of the project`;
  if (mount) why.push(mount);
  if (!why.length) return;
  dockerSync(ctx.root, ['rm', '-f', '-v', name]);
  throw new BrowserFail('seal', `not sealed ${when} the browser:\n${why.map((w) => `  ${w}`).join('\n')}`);
}

async function inContainer(ctx, step, raw, env, refsIn, seconds) {
  const { root } = ctx;
  const project = projectName(root);
  const name = `${project}-browser-${ctx.browser.runs++}`;
  if (root.includes(',')) throw new BrowserFail('path', 'the project folder has a comma in its path, which a docker mount cannot hold. Move the project');
  const args = ['create', '--name', name, '--label', `com.docker.compose.project=${project}`, '--network', sealedNetwork(project), '--init', '--shm-size', '512m',
    '--mount', `type=bind,source=${join(root, BROWSER_DIR)},target=/work/tests,readonly`, ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]),
    ctx.browser.image.id, 'npx', 'playwright', 'test', '-c', '/work/tests/playwright.config.mjs'];
  try {
    must(root, args);
    sealOrFail(ctx, project, name, 'before starting');
    if (refsIn) must(root, ['cp', `${refsIn}${process.platform === 'win32' ? '\\' : '/'}.`, `${name}:/out/refs`]);
    // After a signal the main path stops here: the registry removes the container by its label and exits, and nothing is copied out or written.
    const r = await settle(dockerRun(root, ['start', '-a', name], { timeout: seconds * 1000, maxBytes: MAX_LOG }));
    if (r.cut) dockerSync(root, ['kill', name]);
    sealOrFail(ctx, project, name, 'after');
    must(root, ['cp', `${name}:/out/.`, raw]);
    return { status: r.status, cut: r.cut, log: `${r.stdout}\n${r.stderr}` };
  } finally {
    dockerSync(root, ['rm', '-f', '-v', name]);
  }
}

async function onHost(ctx, spec, raw, env, seconds) {
  const [program, ...rest] = spec.command;
  const r = await settle(track(runProgram(program, rest, { cwd: join(ctx.root, BROWSER_DIR), env: { ...process.env, ...env, PP_OUT: raw }, timeout: seconds * 1000, maxBytes: MAX_LOG })));
  return { status: r.status, cut: r.cut, log: `${r.stdout}\n${r.stderr}` };
}

// One browser step: run the test file, then copy out what it left, hash it, and say what it showed.
export async function runBrowser(ctx, step) {
  const { spec } = ctx.browser;
  const { scenario, label } = ctx.at;
  const file = join(ctx.root, BROWSER_DIR, step.test);
  if (!existsSync(file)) throw new BrowserFail('test', `${BROWSER_DIR}/${step.test} was not found`);
  const viewport = spec.viewports[step.viewport ?? spec.first];
  const seconds = step.timeout ?? spec.seconds;
  const raw = join(ctx.dir, 'browser-raw', `${scenario}.${label}`);
  const refsIn = join(ctx.dir, 'browser-refs', `${scenario}.${label}`);
  rmSync(raw, { recursive: true, force: true });
  mkdirSync(raw, { recursive: true });
  const host = spec.mode === 'host';
  const refs = referencesFor(ctx.refs, spec.mode, scenario, label, refsIn);
  if (host && refs) {
    mkdirSync(join(raw, 'refs'), { recursive: true });
    for (const f of readdirSync(refsIn)) copyFileSync(join(refsIn, f), join(raw, 'refs', f));
  }
  const port = ctx.door[spec.app.service];
  if (host && !port) throw new BrowserFail('door', `host mode opens the app through the door, and ${spec.app.service} is not listed under door in sim.json`);
  const env = {
    PP_APP_URL: host ? `http://127.0.0.1:${port}` : `http://${spec.app.service}:${spec.app.port}`, PP_TEST: step.test, PP_OUT: '/out',
    PP_MODE: ctx.refs ? 'compare' : 'write', PP_VIEWPORT: JSON.stringify(viewport),
  };
  let ran;
  try {
    ran = host ? await onHost(ctx, spec, raw, env, seconds) : await inContainer(ctx, step, raw, env, refs ? refsIn : null, seconds);
  } catch (e) {
    if (e instanceof DockerError) throw new BrowserFail('docker', e.message);
    throw e;
  }
  let found;
  try {
    found = collect(raw, join(ctx.dir, 'evidence'), { scenario, step: label });
  } catch (e) {
    if (e instanceof EvidenceError) throw new BrowserFail('evidence', e.message);
    throw e;
  } finally {
    rmSync(raw, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    rmSync(refsIn, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  ctx.evidence.push(...found);
  if (ran.cut === 'too-large') throw new BrowserFail('too-large', `the browser printed more than ${MAX_LOG / 1024 / 1024} MB of output and was stopped`);
  if (ran.cut) throw new BrowserFail('timeout', `the browser did not finish within ${seconds} seconds and was stopped`);
  if (ran.status !== 0) throw new BrowserFail('test', `the browser test failed (exit ${ran.status}):\n${lastChars(ctx, tail(ran.log, 15), 1500)}`);
  return { screenshots: found.filter((e) => e.kind === 'screenshot').map((e) => ({ name: e.name, verdict: e.verdict })), videos: found.filter((e) => e.kind === 'video').length };
}

const REALTIME = /"kind"\s*:\s*"realtime"/;
const MIN_FREE_GB = 8;

// The end of a long log, with secrets hidden before it is cut.
export const lastChars = (ctx, text, max) => (text.length > max ? (ctx.hide?.(text) ?? text).slice(-max) : text);

// phaseproof sim pull-browser [--check]: says what the image is and how big, and downloads it only without --check. The skill asks the owner first.
export async function simPullBrowser(root, args, out) {
  if (args.length > 1 || (args[0] !== undefined && args[0] !== '--check')) throw new SimRefusal('usage: phaseproof sim pull-browser [--check]');
  let spec;
  try {
    spec = browserSpec(loadManifest(root));
  } catch (e) {
    if (e instanceof ManifestError) throw new SimRefusal(e.message);
    throw e;
  }
  if (!spec || spec.mode !== 'container') throw new SimRefusal('sim/sim.json has no "browser" section in container mode, so there is no browser image to pull');
  if (!Object.hasOwn(PINNED, spec.version)) throw new SimRefusal(`sim.json pins Playwright ${spec.version}, and this phaseproof knows the image for ${Object.keys(PINNED).join(', ')} only`);
  const here = imagePresent(root, imageRef(spec.version));
  out(`browser image: ${imageRef(spec.version)}\nsize: ${PINNED[spec.version].size}\nstate: ${here ? 'present on this machine' : 'not present on this machine'}`);
  if (args[0] === '--check' || here) return;
  try {
    await pullBrowser(root, spec, out);
  } catch (e) {
    if (e instanceof BrowserFail) throw new SimRefusal(e.message);
    throw e;
  }
}

// For doctor: the realtime step needs Node 22, and the browser image is a large download.
export function browserDiagnostics(root, { node = process.versions.node } = {}) {
  const out = [];
  const warn = (text) => out.push({ level: 'warn', text });
  const dir = join(root, 'sim', 'scenarios');
  let names = [];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith('.json')).slice(0, 50);
  } catch {
    return out;
  }
  const using = names.filter((n) => {
    try {
      return lstatSync(join(dir, n)).size <= 128 * 1024 && REALTIME.test(readFileSync(join(dir, n), 'utf8'));
    } catch {
      return false;
    }
  });
  if (using.length && Number(String(node).split('.')[0]) < 22) warn(`${using[0]}${using.length > 1 ? ` and ${using.length - 1} more use` : ' uses'} the realtime step, and this step needs Node 22 (this is Node ${node}), because Node 20 has no built-in WebSocket. phaseproof can still check the scenario files on Node 20`);
  let spec = null;
  try {
    spec = browserSpec(loadManifest(root));
  } catch {
    return out;
  }
  if (!spec || spec.mode !== 'container' || !Object.hasOwn(PINNED, spec.version)) return out;
  try {
    if (imagePresent(root, imageRef(spec.version))) out.push({ level: 'ok', text: `browser image ${PINNED[spec.version].tag} is on this machine` });
    else {
      const free = freeGigabytes(root);
      out.push({ level: free !== null && free < MIN_FREE_GB ? 'warn' : 'ok', text: `browser image ${imageRef(spec.version)} is not on this machine: ${PINNED[spec.version].size}${free === null ? '' : `, and ${free} GB are free here${free < MIN_FREE_GB ? `: less than ${MIN_FREE_GB} GB, so make room before phaseproof sim pull-browser` : ''}`}` });
    }
  } catch (e) {
    if (!(e instanceof DockerError)) throw e;
  }
  return out;
}
