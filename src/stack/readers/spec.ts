// OpenAPI and AsyncAPI descriptions.
import { entry, scalar, value, type Entry, type Node } from '../yaml';
import { readDocuments, type Read } from './read';

export type Operation = { readonly op: string; readonly line: number };

export type Channel = {
  readonly name: string;
  readonly line: number;
  readonly operations: readonly Operation[];
};

type Base = { readonly title: string; readonly titleLine: number };

export type Spec =
  | (Base & { readonly type: 'openapi'; readonly operations: readonly Operation[] })
  | (Base & {
      readonly type: 'asyncapi';
      readonly protocol: string;
      readonly channels: readonly Channel[];
    });

const METHODS: ReadonlySet<string> = new Set([
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'head',
  'options',
]);

const entriesOf = (node: Node | undefined): readonly Entry[] =>
  node && 'entries' in node ? node.entries : [];

const baseOf = (root: Node): Base => {
  const info = entry(root, 'info');
  const title = entry(info?.value, 'title');
  return { title: scalar(title?.value) ?? '', titleLine: title?.line ?? info?.line ?? 1 };
};

const channelOf = ({ key, line, value: channel }: Entry): Channel => ({
  name: key,
  line,
  operations: entriesOf(channel)
    .filter((each) => each.key === 'publish' || each.key === 'subscribe')
    .map((each) => ({
      op: `${each.key} ${scalar(value(each.value, 'operationId')) ?? ''}`.trim(),
      line: each.line,
    })),
});

const eventsOf = (root: Node): Spec => {
  const [server] = entriesOf(value(root, 'servers'));
  return {
    ...baseOf(root),
    type: 'asyncapi',
    protocol: (scalar(value(server?.value, 'protocol')) ?? '').toLowerCase(),
    channels: entriesOf(value(root, 'channels')).map(channelOf),
  };
};

const requestsOf = (root: Node): Spec => ({
  ...baseOf(root),
  type: 'openapi',
  operations: entriesOf(value(root, 'paths')).flatMap((path) =>
    entriesOf(path.value)
      .filter((method) => METHODS.has(method.key))
      .map((method) => ({ op: `${method.key.toUpperCase()} ${path.key}`, line: method.line })),
  ),
});

const specsOf = (root: Node): Spec[] => {
  if (entry(root, 'asyncapi')) return [eventsOf(root)];
  return entry(root, 'openapi') || entry(root, 'swagger') ? [requestsOf(root)] : [];
};

export const readSpec = (text: string): Read<Spec[]> =>
  readDocuments(text, (root) => ({ value: specsOf(root), problems: [] }));
