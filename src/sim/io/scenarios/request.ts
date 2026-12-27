// The request step: one HTTP request through the door, and what came back.
import { attempt, parseJson, setField } from '../../../kernel';
import { fill, subset, type Captures } from '../../scenarios/fill';
import { propertyOf } from '../../scenarios/property';
import { cutTo, MAX_BODY, StepFail } from '../../scenarios/step-fail';
import type { Playing, Step } from './context';

const ABORT_WAIT_MS = 300;
const DEFAULT_SECONDS = 30;

export type Target = { readonly port: number | string; readonly path: string };

const isPlain = (path: string): boolean =>
  path.startsWith('/') &&
  !path.startsWith('//') &&
  ![...path].some((c) => c <= ' ' || c === '#' || c === '\\');

export const doorTarget = (context: Playing, step: Step, captures: Captures): Target => {
  const service = step['door'] ?? Object.keys(context.door)[0];
  const port = context.door[String(service)];
  const path = fill(step['path'], captures);
  if (typeof path !== 'string' || !isPlain(path)) {
    throw new StepFail('path', 'the path after filling in the captures is not a plain path');
  }
  if (!port) throw new StepFail('door', 'the simulation has no door port for this request');
  return { port, path };
};

type Sent = {
  readonly url: string;
  // A step with none, which only a kind written as a list can be, is a GET.
  readonly method: string | undefined;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string | undefined;
  readonly seconds: number;
};

const givenHeaders = (step: Step, captures: Captures): Readonly<Record<string, unknown>> => {
  const filled = fill(step['headers'] ?? {}, captures);
  if (filled === null || filled === undefined) throw new TypeError('the step has no headers');
  return Object.fromEntries(
    Object.entries(filled).map(([name, value]) => [name.toLowerCase(), value]),
  );
};

const headersOf = (step: Step, captures: Captures, hasBody: boolean): Sent['headers'] => {
  const given = givenHeaders(step, captures);
  const headers = {
    ...given,
    ...(hasBody ? { 'content-type': given['content-type'] ?? 'application/json' } : {}),
    // A docker call between two steps blocks this process, so a kept connection the app has
    // closed since would be used again and fail the step.
    connection: given['connection'] ?? 'close',
  };
  return Object.fromEntries(Object.entries(headers).map(([name, value]) => [name, String(value)]));
};

const sentFor = (context: Playing, step: Step, captures: Captures): Sent => {
  const { port, path } = doorTarget(context, step, captures);
  const body =
    step['body'] === undefined ? undefined : JSON.stringify(fill(step['body'], captures));
  return {
    url: `http://127.0.0.1:${port}${path}`,
    method: step['method'] === undefined ? undefined : String(step['method']),
    headers: headersOf(step, captures, body !== undefined),
    body,
    seconds: Number(step['timeout'] ?? DEFAULT_SECONDS),
  };
};

type Answer = { readonly response: Response; readonly raw: string };

const bodyOf = async (response: Response): Promise<string> => {
  const held: { readonly chunks: Uint8Array[]; size: number } = { chunks: [], size: 0 };
  for await (const chunk of response.body ?? []) {
    setField(held, 'size', held.size + chunk.length);
    if (held.size > MAX_BODY) {
      throw new StepFail('too-large', `the answer is larger than ${MAX_BODY / 1024} KB`);
    }
    held.chunks.push(chunk);
  }
  return Buffer.concat(held.chunks).toString('utf8');
};

const fetched = async ({ url, method, headers, body }: Sent, signal: AbortSignal) => {
  const response = await fetch(url, {
    ...(method === undefined ? {} : { method }),
    headers,
    ...(body === undefined ? {} : { body }),
    redirect: 'manual',
    signal,
  });
  return { response, raw: await bodyOf(response) };
};

// After an abort the call is waited for only a moment.
const givenUp = (signal: AbortSignal): Promise<never> =>
  new Promise((_, reject) =>
    signal.addEventListener(
      'abort',
      () => setTimeout(() => reject(new Error('aborted')), ABORT_WAIT_MS),
      { once: true },
    ),
  );

const failureOf = (error: unknown, hasTimedOut: boolean): StepFail => {
  if (error instanceof StepFail) return error;
  const cause = propertyOf(propertyOf(error, 'cause'), 'code');
  const why = cause ?? propertyOf(error, 'name') ?? 'error';
  return new StepFail(
    hasTimedOut ? 'timeout' : 'unreachable',
    `the request did not complete (${String(why)})`,
  );
};

// One controller of our own, held for the whole call: AbortSignal.timeout and AbortSignal.any are
// held weakly on Node 20 and can lose the abort.
const call = async (context: Playing, sent: Sent): Promise<Answer> => {
  const { stopper } = context.machine;
  const control = new AbortController();
  const late = new AbortController();
  const timer = setTimeout(() => {
    late.abort();
    control.abort();
  }, sent.seconds * 1000);
  const stop = (): void => control.abort();
  stopper.signal().addEventListener('abort', stop, { once: true });
  try {
    // Tracked and stopped by the stopper on a signal, so the cleanup waits for it.
    const work = stopper.track(fetched(sent, control.signal));
    work.catch(() => {});
    return await Promise.race([work, givenUp(control.signal)]);
  } catch (error) {
    throw failureOf(error, late.signal.aborted);
  } finally {
    clearTimeout(timer);
    stopper.signal().removeEventListener('abort', stop);
  }
};

const seenOf = (context: Playing, step: Step, { response, raw }: Answer) => {
  const parsed = attempt(() => parseJson(raw));
  const asked = propertyOf(step['expect'], 'headers') ?? {};
  const names = ['content-type', ...Object.keys(asked)];
  return {
    status: response.status,
    headers: Object.fromEntries(names.map((name) => [name, response.headers.get(name)])),
    ...(parsed.ok ? { json: parsed.value } : { text: cutTo(context.hide, raw, 2000) }),
  };
};

type SeenAnswer = ReturnType<typeof seenOf>;

const checkStatus = (want: unknown, status: number): void => {
  const statuses: readonly unknown[] = [propertyOf(want, 'status') ?? []].flat();
  if (statuses.length && !statuses.includes(status)) {
    throw new StepFail('status', `expected status ${statuses.join(' or ')}, got ${status}`);
  }
};

const checkAnswer = (want: unknown, seen: SeenAnswer, captures: Captures): void => {
  checkStatus(want, seen.status);
  const fields = Object.entries(propertyOf(want, 'json') ?? {});
  const paths = Object.fromEntries(fields.map(([path, value]) => [`json.${path}`, value]));
  subset(seen, paths, { captures, what: 'field' });
  for (const [name, part] of Object.entries(propertyOf(want, 'headers') ?? {})) {
    if (String(seen.headers[name] ?? '').includes(String(fill(part, captures)))) continue;
    throw new StepFail('header', `header ${name} does not hold the expected text`);
  }
};

export const request = async (
  context: Playing,
  step: Step,
  captures: Captures,
): Promise<unknown> => {
  const answer = await call(context, sentFor(context, step, captures));
  const seen = seenOf(context, step, answer);
  checkAnswer(step['expect'], seen, captures);
  return seen;
};
