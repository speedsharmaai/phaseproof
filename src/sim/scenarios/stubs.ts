// The WireMock stubs of a mocked API, from its OpenAPI file or from calls written out.
import { propertyOf } from './property';

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

export type Stub = {
  readonly file: string;
  readonly mapping: Readonly<Record<string, unknown>>;
};

type Call = {
  readonly method: string;
  readonly path: string;
  readonly status: unknown;
  readonly body: unknown;
  readonly headers?: unknown;
};

const slug = (path: string): string =>
  path
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const pathPattern = (path: string): string =>
  path
    .split('/')
    .map((part) =>
      /^\{[^}]+\}$/.test(part) ? '[^/]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('/');

const stubOf = ({ method, path, status, body, headers }: Call): Stub => {
  const response = {
    status,
    headers: Object.fromEntries([
      ['Content-Type', 'application/json'],
      ...Object.entries(headers ?? {}),
    ]),
    ...(body !== null && body !== undefined ? { jsonBody: body } : {}),
  };
  const url = path.includes('{') ? { urlPathPattern: pathPattern(path) } : { urlPath: path };
  return {
    file: `${method.toLowerCase()}-${slug(path)}.json`,
    mapping: { name: `${method} ${path}`, request: { method, ...url }, response },
  };
};

const exampleOf = (response: unknown): unknown => {
  const json = propertyOf(propertyOf(response, 'content'), 'application/json');
  const examples = propertyOf(json, 'examples');
  const first: unknown = examples ? Object.values(examples)[0] : null;
  return (
    propertyOf(first, 'value') ??
    propertyOf(json, 'example') ??
    propertyOf(propertyOf(json, 'schema'), 'example') ??
    null
  );
};

// The first success answer the operation lists.
const operationStub = (method: string, path: string, operation: unknown): Stub => {
  const responses = propertyOf(operation, 'responses') ?? {};
  const [ok] = Object.keys(responses)
    .filter((status) => /^2\d\d$/.test(status))
    .sort();
  const body = ok ? exampleOf(propertyOf(responses, ok)) : null;
  return stubOf({ method, path, status: ok ? Number(ok) : 200, body });
};

export const stubsFromSpec = (spec: unknown): readonly Stub[] =>
  Object.entries(propertyOf(spec, 'paths') ?? {}).flatMap(([path, item]) =>
    METHODS.flatMap((method) => {
      const operation = propertyOf(item, method);
      return operation ? [operationStub(method.toUpperCase(), path, operation)] : [];
    }),
  );

const callStub = (call: unknown): Stub => {
  if (call === null) throw new TypeError('the list of calls holds an empty entry');
  const path = propertyOf(call, 'path');
  if (typeof path !== 'string') throw new TypeError('a call names no path');
  return stubOf({
    method: String(propertyOf(call, 'method') ?? 'GET').toUpperCase(),
    path,
    status: propertyOf(call, 'status') ?? 200,
    body: propertyOf(call, 'body') ?? null,
    headers: propertyOf(call, 'headers') ?? {},
  });
};

export const stubsFromCalls = (calls: readonly unknown[]): readonly Stub[] => calls.map(callStub);
