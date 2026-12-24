// What a scenario file may hold.
export const SCENARIOS = 'sim/scenarios';

export const LIMITS = {
  steps: 40,
  cleanup: 10,
  within: 300,
  argv: 30,
  text: 2000,
  says: 200,
  manual: 30,
  entries: 30,
  files: 50,
  bytes: 128 * 1024,
  timeout: 120,
} as const;

export const BROWSER_TIMEOUT = 600;
// A value nested deeper than this is refused, so that reading it never runs out of stack.
export const MAX_NESTING = 1000;

export const NAME = /^[a-z0-9][a-z0-9-]{0,60}$/;
// {{name.field}} is a reference only when what is between the braces looks like one; anything else
// (Erlang tuples, JSON) is plain text.
export const REF = /^[a-z][a-z0-9-]{0,40}(\.[A-Za-z0-9_-]+)*$/;
export const PATH = /^[A-Za-z_][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+){0,7}$/;

export const STEP_KINDS = {
  request: { need: ['method', 'path'], may: ['door', 'headers', 'body', 'expect'] },
  run: { need: ['service', 'argv'], may: ['expect'] },
  send: { need: ['service', 'topic', 'message'], may: [] },
  receive: { need: ['service', 'topic', 'within'], may: ['match'] },
  called: { need: ['api', 'method', 'path', 'count'], may: ['body', 'status'] },
  fault: { need: ['action'], may: ['service', 'api', 'method', 'path', 'ms', 'status', 'json'] },
  realtime: { need: ['path', 'send', 'match', 'within'], may: ['door'] },
  browser: { need: ['test'], may: ['viewport'] },
  wait: { need: ['within', 'poll'], may: ['every'] },
} as const;

export const SCENARIO_KEYS: readonly string[] = ['title', 'why', 'manual', 'steps', 'cleanup'];
export const POLLABLE: readonly unknown[] = ['request', 'run', 'called'];
