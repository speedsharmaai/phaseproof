// Asks a reviewer that is reached over HTTP.
import { isRecord, parseJson, attempt } from '../../kernel';
import { hostOf, type Provider } from '../../phase';
import { duration } from '../outside';

export type HttpProvider = Extract<Provider, { readonly kind: 'http' }>;

export type Question = {
  readonly model: string;
  readonly brief: string;
  readonly env: NodeJS.ProcessEnv;
};

type Answer = {
  readonly status: number;
  readonly isOk: boolean;
  readonly retryAfter: string | null;
  readonly body: string;
};

type Sending = { readonly url: string; readonly key: string | null | undefined };

// One request. A redirect is refused, so the brief and the key go only where `allow` showed.
const send = async (provider: HttpProvider, { url, key }: Sending, question: Question) => {
  const timer = new AbortController();
  const stop = setTimeout(() => timer.abort(), provider.timeoutMs);
  const host = hostOf(provider);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(key ? { authorization: `Bearer ${key}` } : {}),
        ...provider.headers,
      },
      body: JSON.stringify({
        model: question.model,
        messages: [{ role: 'user', content: question.brief }],
        stream: false,
      }),
      signal: timer.signal,
      redirect: 'error',
    });
    const body = await response.text();
    const retryAfter = response.headers.get('retry-after');
    return { status: response.status, isOk: response.ok, retryAfter, body };
  } catch (error) {
    if (timer.signal.aborted) {
      const late = `${host} did not answer within ${duration(provider.timeoutMs)}`;
      throw new Error(late, { cause: error });
    }
    if (!(error instanceof TypeError)) throw error;
    const code = isRecord(error.cause) ? error.cause['code'] : undefined;
    const why = `cannot reach ${host} (${code ?? error.message}). Is it running?`;
    throw new Error(why, { cause: error });
  } finally {
    clearTimeout(stop);
  }
};

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

const isWorthRetrying = ({ status }: Answer): boolean => status === 429 || status >= 500;

// Once more, after as long as the server asks, up to a minute.
const sendTwice = async (provider: HttpProvider, sending: Sending, question: Question) => {
  const first = await send(provider, sending, question);
  if (!isWorthRetrying(first)) return first;
  await sleep(Math.min(60, Math.max(0, Number(first.retryAfter) || 2)) * 1000);
  return send(provider, sending, question);
};

const member = (value: unknown, name: string): unknown =>
  isRecord(value) ? value[name] : undefined;

// `choices` is read as a list, or as an object with a "0".
const firstOf = (value: unknown): unknown => (Array.isArray(value) ? value[0] : member(value, '0'));

const textIn = (provider: HttpProvider, body: string, shown: string): string => {
  const host = hostOf(provider);
  const parsed = attempt(() => parseJson(body));
  if (!parsed.ok) {
    throw new Error(`${host} answered with something that is not JSON: ${shown.slice(0, 100)}`);
  }
  const choice = firstOf(member(parsed.value, 'choices'));
  const text = member(member(choice, 'message'), 'content');
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error(`${host} answered without any text`);
  }
  return text;
};

type Sent = { readonly url: string; readonly model: string; readonly shown: string };

const refusal = (provider: HttpProvider, { status }: Answer, sent: Sent): string => {
  const host = hostOf(provider);
  if (status === 401 || status === 403) {
    return `${host} refused the key (HTTP ${status}). Check the value of ${provider.keyEnv ?? 'the key variable'}`;
  }
  if (status === 404) {
    return `${sent.url} answered 404. Check baseUrl and that the model "${sent.model}" exists there`;
  }
  return `${host} answered HTTP ${status}: ${sent.shown.slice(0, 200)}`;
};

export const askHttp = async (provider: HttpProvider, question: Question): Promise<string> => {
  const { keyEnv } = provider;
  const key = keyEnv ? question.env[keyEnv] : null;
  if (keyEnv && !key) {
    throw new Error(`the environment variable ${keyEnv} is not set, so nothing was sent`);
  }
  const url = `${provider.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const answer = await sendTwice(provider, { url, key }, question);
  // A server may repeat the key in what it says.
  const shown = key ? answer.body.split(key).join('***') : answer.body;
  if (!answer.isOk) {
    throw new Error(refusal(provider, answer, { url, model: question.model, shown }));
  }
  return textIn(provider, answer.body, shown);
};
