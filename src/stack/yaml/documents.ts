// The documents of a file, divided by `---` and `...`, each read on its own.
import { newBudget, type AliasBudget } from './anchors';
import { readDocument } from './document';
import { Unreadable, type Node } from './node';

export type Document = { readonly node: Node | null; readonly error?: string };

type Part =
  { readonly firstLine: number; readonly lines: readonly string[] } | { readonly error: string };

const isDivider = (line: string): boolean => /^---(\s|$)/.test(line) || /^\.\.\.\s*$/.test(line);

const split = (text: string): readonly Part[] => {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const dividers = lines.flatMap((line, index) => (isDivider(line) ? [index] : []));
  return [-1, ...dividers].flatMap((divider, position): Part[] => {
    const rest = lines[divider] ?? '';
    const body = lines.slice(divider + 1, dividers[position] ?? lines.length);
    if (divider < 0 || !/^---\s+(?!#)\S/.test(rest)) {
      return [{ firstLine: divider + 2, lines: body }];
    }
    // What follows such a line is left unread, up to the next divider.
    const error = `line ${divider + 1}: content after "---" on the same line`;
    return [{ error }];
  });
};

const read = (part: Part, budget: AliasBudget): Document => {
  if ('error' in part) return { node: null, error: part.error };
  try {
    return { node: readDocument(part.lines.join('\n'), part.firstLine, budget) };
  } catch (error) {
    if (!(error instanceof Unreadable)) throw error;
    return { node: null, error: error.message };
  }
};

export const parseDocs = (text: string): readonly Document[] => {
  const budget = newBudget();
  return split(text)
    .map((part) => read(part, budget))
    .filter((document) => document.node || document.error);
};

export const parseYaml = (text: string): Node | null => {
  const [first] = parseDocs(text);
  if (first?.error) throw new Unreadable(first.error);
  return first?.node ?? null;
};
