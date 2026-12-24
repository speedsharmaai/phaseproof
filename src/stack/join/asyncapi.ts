// An AsyncAPI description makes a queue of each channel of a broker that the project uses.
import type { SpecFile } from '../findings';
import { isWithin } from '../folders';
import type { Channel, Spec } from '../readers/spec';
import { ALIASES, KIND } from '../table';
import { RANK } from './attach';
import type { Evidence, UnmatchedSpec } from './entry';
import type { Registry, Slot } from './registry';

type AsyncApi = Extract<Spec, { readonly type: 'asyncapi' }>;

const DEPLOYED: ReadonlySet<string> = new Set(['compose', 'kubernetes', 'helm', 'broker']);

type Carried = { readonly broker: Slot; readonly file: string };

const addChannel = (registry: Registry, { broker, file }: Carried, channel: Channel): void => {
  const evidence = [...broker.evidence.values()];
  const running = evidence.find((each) => DEPLOYED.has(each.type)) ?? evidence[0];
  const slot = registry.make(`channel:${channel.name}`, broker.folder);
  const via = registry.factsOf(broker).display ?? broker.canon;
  registry.learn(slot, { kind: KIND.queue, rank: RANK.own, display: channel.name, via });
  registry.add(slot, { type: 'spec', file, line: channel.line, note: channel.name });
  // The broker's own place stands for the channel's.
  const shared: Evidence = { ...running, type: 'broker' };
  registry.add(slot, shared);
  const operations = channel.operations.map((operation) => ({ ...operation, file }));
  registry.learn(slot, { operations });
};

const brokersOf = (registry: Registry, spec: AsyncApi, { file, folder }: SpecFile): Slot[] => {
  const broker = ALIASES.get(spec.protocol) ?? ALIASES.get(spec.protocol.replace(/s$/, ''));
  if (!broker) return [];
  return registry.find(broker, folder).filter((slot) => isWithin(slot.folder, file));
};

export const joinAsyncApi = (
  registry: Registry,
  at: SpecFile,
  spec: AsyncApi,
): readonly UnmatchedSpec[] => {
  const brokers = brokersOf(registry, spec, at);
  for (const broker of brokers) {
    for (const channel of spec.channels) addChannel(registry, { broker, file: at.file }, channel);
  }
  if (brokers.length) return [];
  const operations = spec.channels.map((channel) => channel.name);
  return [{ file: at.file, title: spec.title, type: spec.type, operations }];
};
