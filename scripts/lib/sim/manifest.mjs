import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

export const MANIFEST = 'sim/sim.json';
export const OVERLAY = 'sim/compose.sim.yml';
export const DOOR = 'door';
const HEALTH = ['healthcheck', 'exit0'];
const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

export class ManifestError extends Error {}

const isPath = (p) => typeof p === 'string' && p !== '' && !isAbsolute(p) && !/^[A-Za-z]:/.test(p) && !p.split(/[\\/]/).includes('..');
const isPort = (n) => Number.isInteger(n) && n >= 1 && n <= 65535;
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function checkManifest(m) {
  const problems = [];
  const bad = (key, message) => problems.push({ key, message });
  if (!plain(m)) return [{ key: 'sim.json', message: 'the file must hold one JSON object' }];
  if (m.version !== 1) bad('version', 'must be 1');
  if (typeof m.name !== 'string' || !NAME.test(m.name)) bad('name', 'must be a short name made of letters, digits, "-" and "_"');
  if (m.compose !== undefined && !(Array.isArray(m.compose) && m.compose.every(isPath))) bad('compose', 'must be a list of paths inside the project');
  if (m.overlay !== undefined && !isPath(m.overlay)) bad('overlay', 'must be a path inside the project');
  if (m.timeoutSeconds !== undefined && !(Number.isInteger(m.timeoutSeconds) && m.timeoutSeconds >= 1 && m.timeoutSeconds <= 1800)) bad('timeoutSeconds', 'must be a whole number of seconds from 1 to 1800');

  const services = plain(m.services) ? m.services : {};
  if (!plain(m.services) || !Object.keys(services).length) bad('services', 'list every service of the simulation, each with how to tell it is healthy');
  for (const [name, s] of Object.entries(services)) {
    if (name === DOOR) bad(`services.${name}`, `"${DOOR}" is the proxy phaseproof adds; do not list it`);
    else if (!NAME.test(name)) bad(`services.${name}`, 'is not a valid service name');
    else if (!plain(s) || s.health === undefined) bad(`services.${name}.health`, `service "${name}" has no health check: set it to "healthcheck" (its compose definition has one) or "exit0" (a job that runs once and finishes)`);
    else if (!HEALTH.includes(s.health)) bad(`services.${name}.health`, `service "${name}" has health "${s.health}", which is not known: use "healthcheck" or "exit0"`);
  }

  if (!plain(m.door) || !Object.keys(m.door).length) bad('door', 'name at least one service and its port, so the host has a way in');
  else {
    const seen = new Set();
    for (const [name, port] of Object.entries(m.door)) {
      if (!(name in services)) bad(`door.${name}`, `service "${name}" is not in services`);
      if (!isPort(port)) bad(`door.${name}`, 'must be a port number from 1 to 65535');
      else if (seen.has(port)) bad(`door.${name}`, `port ${port} is already used by another door entry`);
      seen.add(port);
    }
  }

  if (m.mocks !== undefined && !plain(m.mocks)) bad('mocks', 'must be an object with one entry per mocked API');
  for (const [api, mock] of Object.entries(plain(m.mocks) ? m.mocks : {})) {
    if (!NAME.test(api)) bad(`mocks.${api}`, 'is not a valid API name');
    else if (!plain(mock) || !(mock.service in services)) bad(`mocks.${api}.service`, `must name a service of the simulation that runs the mock for "${api}"`);
    else if (!isPort(mock.port)) bad(`mocks.${api}.port`, 'must be a port number from 1 to 65535');
    else if (mock.spec !== undefined && !isPath(mock.spec)) bad(`mocks.${api}.spec`, 'must be a path inside the project');
    for (const [svc, key] of Object.entries(plain(mock?.env) ? mock.env : {})) {
      if (!(svc in services) || typeof key !== 'string' || !ENV_KEY.test(key)) bad(`mocks.${api}.env.${svc}`, 'must name a service of the simulation and an environment key');
    }
  }
  if (m.noise !== undefined) checkNoise(m.noise, bad);
  if (m.redact !== undefined && !(Array.isArray(m.redact) && m.redact.length <= 200 && m.redact.every((v) => typeof v === 'string' && v.length <= 4000))) bad('redact', 'must be a list of at most 200 texts to keep out of the proof report');
  if (m.browser !== undefined) checkBrowser(m.browser, services, bad);
  return problems;
}

// Names Chromium upgrades to https by itself (the whole top-level domain is on its HSTS preload list), so http://<name>:port never loads.
export const HSTS_NAMES = ['app', 'dev', 'page', 'new', 'day', 'foo', 'how', 'soy', 'zip', 'mov', 'nexus', 'channel'];
const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const VIEW = /^[a-z][a-z0-9-]{0,20}$/;
function checkBrowser(b, services, bad) {
  if (!plain(b) || Object.keys(b).some((k) => !['playwright', 'app', 'viewports', 'mode', 'command', 'timeoutSeconds'].includes(k))) return bad('browser', 'must be an object with playwright, app, viewports, mode, command and timeoutSeconds only');
  if (!(typeof b.playwright === 'string' && VERSION.test(b.playwright))) bad('browser.playwright', 'must be the exact Playwright version, like "1.65.2": it names the image, and the test files must install the same one');
  if (!plain(b.app) || !(b.app.service in services) || !isPort(b.app.port)) bad('browser.app', 'must name a service of the simulation and its port, {"service": "...", "port": 3000}: the address the browser opens');
  else if (HSTS_NAMES.includes(b.app.service)) bad('browser.app.service', `"${b.app.service}" is also a top-level domain that Chromium always opens over https, so http://${b.app.service}:${b.app.port} never loads. Give the service another name in the compose files`);
  const views = b.viewports;
  if (views !== undefined && (!plain(views) || !Object.keys(views).length || Object.keys(views).length > 8)) bad('browser.viewports', 'must list 1 to 8 named sizes, like {"desktop": {"width": 1280, "height": 720}}: the first is the default (1280 by 720 when not set)');
  else for (const [name, v] of Object.entries(views ?? {})) if (!VIEW.test(name) || !plain(v) || Object.keys(v).sort().join() !== 'height,width' || ![v.width, v.height].every((n) => Number.isInteger(n) && n >= 200 && n <= 4000)) bad(`browser.viewports.${name}`, 'must be a lower-case name with {"width", "height"} whole numbers from 200 to 4000');
  if (b.mode !== undefined && !['container', 'host'].includes(b.mode)) bad('browser.mode', 'must be "container" (the default, sealed) or "host" (a browser on this machine, never proof)');
  if (b.mode === 'host') {
    if (!Array.isArray(b.command) || !b.command.length || b.command.length > 20 || !b.command.every((a) => typeof a === 'string' && a !== '' && a.length < 500)) bad('browser.command', 'host mode needs the command to run, as a list: ["npx", "playwright", "test"]');
  } else if (b.command !== undefined) bad('browser.command', 'is only for host mode');
  if (b.timeoutSeconds !== undefined && !(Number.isInteger(b.timeoutSeconds) && b.timeoutSeconds >= 10 && b.timeoutSeconds <= 1800)) bad('browser.timeoutSeconds', 'must be a whole number of seconds from 10 to 1800');
}

const RULES = ['ignore', 'any-id', 'sort'];
const FIELD = /^[A-Za-z][A-Za-z0-9_]{0,30}$/;
// A rule names one scenario, one capture and one field. A wildcard, a whole capture or a path is not a field.
function checkNoise(noise, bad) {
  if (!Array.isArray(noise) || noise.length > 100) return bad('noise', 'must be a list of at most 100 rules');
  const seen = new Map();
  noise.forEach((r, i) => {
    const key = `noise.${i}`;
    if (!plain(r) || Object.keys(r).some((k) => !['scenario', 'capture', 'field', 'rule', 'by'].includes(k))) return bad(key, 'must be an object with scenario, capture, field and rule');
    for (const k of ['scenario', 'capture']) if (!(typeof r[k] === 'string' && /^[a-z0-9][a-z0-9-]{0,60}$/.test(r[k]))) bad(`${key}.${k}`, `must name one ${k} exactly: no wildcard, no list, no empty value`);
    if (!(typeof r.field === 'string' && FIELD.test(r.field))) bad(`${key}.field`, 'must name one field exactly: no wildcard, no path, no empty value, and never the whole capture');
    const at = `${r.scenario}/${r.capture}/${r.field}`;
    if (seen.has(at)) bad(key, `names the same scenario, capture and field as noise.${seen.get(at)}: one rule each, so the first does not silently win`);
    else seen.set(at, i);
    if (!RULES.includes(r.rule)) bad(`${key}.rule`, `must be one of ${RULES.join(', ')}`);
    if (r.by !== undefined && !(r.rule === 'sort' && typeof r.by === 'string' && FIELD.test(r.by))) bad(`${key}.by`, 'is only for the sort rule and must be one field name');
  });
}

export const formatProblems = (problems) => problems.map((p) => `${MANIFEST}: ${p.key}: ${p.message}`).join('\n');

export function loadManifest(root) {
  let text;
  try {
    text = readFileSync(join(root, MANIFEST), 'utf8');
  } catch {
    throw new ManifestError(`${MANIFEST} was not found. Run phaseproof sim init to write a first one`);
  }
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch (e) {
    throw new ManifestError(`${MANIFEST} is not valid JSON (${e.message})`);
  }
  const problems = checkManifest(manifest);
  if (problems.length) throw new ManifestError(formatProblems(problems));
  return manifest;
}
