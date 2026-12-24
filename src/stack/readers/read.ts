// What a reader found, and the lines it could not make sense of. A file that cannot be read at
// all throws `Unreadable` instead.
import { parseDocs, type Node } from '../yaml';

export type Read<T> = { readonly value: T; readonly problems: readonly string[] };

export type Dependency = {
  readonly pkg: string;
  readonly line: number | undefined;
  readonly dev?: boolean;
  readonly noRequire?: boolean;
  // Set for one that came in through an include: the file it is written in.
  readonly file?: string;
};

export type Manifest = { readonly name: string | null; readonly deps: Dependency[] };

export const problemAt = (line: number, why: string): string => `line ${line}: ${why}`;

// Reads every document of a YAML file, and keeps problems in the order of the file.
export const readDocuments = <T>(text: string, read: (root: Node) => Read<T[]>): Read<T[]> => {
  const documents = parseDocs(text).map(({ node, error }): Read<T[]> => {
    if (error) return { value: [], problems: [error] };
    return node ? read(node) : { value: [], problems: [] };
  });
  return {
    value: documents.flatMap((document) => document.value),
    problems: documents.flatMap((document) => document.problems),
  };
};
