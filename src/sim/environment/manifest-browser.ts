// The browser section of sim.json.
import { isRecord } from '../../kernel';
import { isPort, isWholeFrom, problem, type Problem } from './manifest-types';

// Names Chromium upgrades to https by itself (the whole top-level domain is on its HSTS preload
// list), so http://<name>:port never loads.
export const HSTS_NAMES: readonly string[] = [
  ...['app', 'dev', 'page', 'new', 'day', 'foo', 'how', 'soy', 'zip', 'mov', 'nexus', 'channel'],
];
const KEYS = ['playwright', 'app', 'viewports', 'mode', 'command', 'timeoutSeconds'];
const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const VIEW = /^[a-z][a-z0-9-]{0,20}$/;
const MODES: readonly unknown[] = ['container', 'host'];

type Section = Readonly<Record<string, unknown>>;
type ServiceEntries = Readonly<Record<string, unknown>>;

const versionProblems = ({ playwright }: Section): readonly Problem[] => {
  if (typeof playwright === 'string' && VERSION.test(playwright)) return [];
  const message =
    'must be the exact Playwright version, like "1.65.2": it names the image, and the test ' +
    'files must install the same one';
  return [problem('browser.playwright', message)];
};

const appProblems = ({ app }: Section, services: ServiceEntries): readonly Problem[] => {
  if (!isRecord(app) || !(String(app['service']) in services) || !isPort(app['port'])) {
    const message =
      'must name a service of the simulation and its port, {"service": "...", "port": 3000}: ' +
      'the address the browser opens';
    return [problem('browser.app', message)];
  }
  const service = app['service'];
  if (typeof service !== 'string' || !HSTS_NAMES.includes(service)) return [];
  const message =
    `"${service}" is also a top-level domain that Chromium always opens over https, so ` +
    `http://${service}:${app['port']} never loads. Give the service another name in the ` +
    'compose files';
  return [problem('browser.app.service', message)];
};

const isSize = (size: unknown): boolean => isWholeFrom(size, 200, 4000);

const isViewport = (name: string, view: unknown): boolean =>
  VIEW.test(name) &&
  isRecord(view) &&
  Object.keys(view).sort().join() === 'height,width' &&
  [view['width'], view['height']].every(isSize);

const viewportProblems = ({ viewports }: Section): readonly Problem[] => {
  if (viewports === undefined) return [];
  const count = isRecord(viewports) ? Object.keys(viewports).length : 0;
  if (!isRecord(viewports) || count === 0 || count > 8) {
    const message =
      'must list 1 to 8 named sizes, like {"desktop": {"width": 1280, "height": 720}}: the ' +
      'first is the default (1280 by 720 when not set)';
    return [problem('browser.viewports', message)];
  }
  return Object.entries(viewports)
    .filter(([name, view]) => !isViewport(name, view))
    .map(([name]) =>
      problem(
        `browser.viewports.${name}`,
        'must be a lower-case name with {"width", "height"} whole numbers from 200 to 4000',
      ),
    );
};

const isArgument = (value: unknown): boolean =>
  typeof value === 'string' && value !== '' && value.length < 500;

const isCommand = (command: unknown): boolean =>
  Array.isArray(command) && command.length > 0 && command.length <= 20 && command.every(isArgument);

const commandProblems = ({ mode, command }: Section): readonly Problem[] => {
  if (mode !== 'host') {
    return command === undefined ? [] : [problem('browser.command', 'is only for host mode')];
  }
  if (isCommand(command)) return [];
  const message = 'host mode needs the command to run, as a list: ["npx", "playwright", "test"]';
  return [problem('browser.command', message)];
};

const modeProblems = ({ mode }: Section): readonly Problem[] => {
  if (mode === undefined || MODES.includes(mode)) return [];
  const message =
    'must be "container" (the default, sealed) or "host" (a browser on this machine, never ' +
    'proof)';
  return [problem('browser.mode', message)];
};

const timeoutProblems = ({ timeoutSeconds }: Section): readonly Problem[] => {
  if (timeoutSeconds === undefined || isWholeFrom(timeoutSeconds, 10, 1800)) return [];
  const message = 'must be a whole number of seconds from 10 to 1800';
  return [problem('browser.timeoutSeconds', message)];
};

export const browserProblems = (section: unknown, services: ServiceEntries): readonly Problem[] => {
  if (!isRecord(section) || Object.keys(section).some((key) => !KEYS.includes(key))) {
    const message =
      'must be an object with playwright, app, viewports, mode, command and timeoutSeconds only';
    return [problem('browser', message)];
  }
  return [
    ...versionProblems(section),
    ...appProblems(section, services),
    ...viewportProblems(section),
    ...modeProblems(section),
    ...commandProblems(section),
    ...timeoutProblems(section),
  ];
};
