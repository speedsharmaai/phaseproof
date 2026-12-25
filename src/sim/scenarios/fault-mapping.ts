// The mapping a mock is given so that it misbehaves on one path.
type MockStep = {
  readonly action?: unknown;
  readonly path?: unknown;
  readonly method?: unknown;
  readonly status?: unknown;
  readonly ms?: unknown;
  readonly json?: unknown;
};

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const responseOf = ({ action, status, ms, json }: MockStep): object | undefined => {
  if (action === 'error') return { status };
  if (action === 'drop') return { fault: 'CONNECTION_RESET_BY_PEER' };
  if (action !== 'slow') return undefined;
  return {
    status: status ?? 200,
    fixedDelayMilliseconds: ms,
    ...(json ? { headers: { 'Content-Type': 'application/json' }, jsonBody: json } : {}),
  };
};

export const faultMapping = (id: string, step: MockStep): object => {
  if (typeof step.path !== 'string') throw new TypeError('a mock fault names no path');
  const method = step.method ? { method: step.method } : {};
  return {
    id,
    priority: 1,
    request: { urlPathPattern: `${escaped(step.path)}(/.*)?`, ...method },
    response: responseOf(step),
  };
};
