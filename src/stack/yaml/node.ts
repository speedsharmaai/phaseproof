// What a YAML document reads as, and how readers look into it.
export class Unreadable extends Error {}

export type ScalarNode = { readonly line: number; readonly scalar: string };

// Block text is never read. Its node has no scalar, so it reads as absent.
export type UnreadNode = { readonly line: number; readonly unread: true };

// `size` is how many nodes a reader walking this one would meet, aliases counted at every use.
export type ListNode = {
  readonly line: number;
  readonly list: readonly Node[];
  readonly size: number;
};

export type Entry = { readonly key: string; readonly line: number; readonly value: Node };

export type MapNode = {
  readonly line: number;
  readonly entries: readonly Entry[];
  readonly size: number;
};

export type Node = ScalarNode | UnreadNode | ListNode | MapNode;

export const bad = (line: number, why: string): never => {
  throw new Unreadable(`line ${line}: ${why}`);
};

export const sizeOf = (node: Node): number => ('size' in node ? node.size : 1);

const totalSize = (nodes: readonly Node[]): number =>
  nodes.reduce((sum, node) => sum + sizeOf(node), 1);

export const listNode = (line: number, list: readonly Node[]): ListNode => ({
  line,
  list,
  size: totalSize(list),
});

export const mapNode = (line: number, entries: readonly Entry[]): MapNode => ({
  line,
  entries,
  size: totalSize(entries.map((each) => each.value)),
});

type Maybe = Node | null | undefined;

export const entry = (node: Maybe, key: string): Entry | undefined =>
  node && 'entries' in node ? node.entries.find((each) => each.key === key) : undefined;

export const value = (node: Maybe, key: string): Node | undefined => entry(node, key)?.value;

export const scalar = (node: Maybe): string | undefined =>
  node && 'scalar' in node ? node.scalar : undefined;

export const items = (node: Maybe): readonly Node[] => (node && 'list' in node ? node.list : []);
