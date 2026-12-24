// The two files `sim init` writes, as text a person will read and change.
import { isRecord } from '../../kernel';

// Compose reads a single $ as the start of a variable.
const dollars = (text: string): string => text.replaceAll('$', '$$$$');

const keyOf = (name: string): string => (/^[\w.-]+$/.test(name) ? name : JSON.stringify(name));

export const yamlOf = (value: object, depth = 0): string => {
  const pad = '  '.repeat(depth);
  return Object.entries(value)
    .map(([name, held]) => {
      if (isRecord(held)) return `${pad}${keyOf(name)}:\n${yamlOf(held, depth + 1)}`;
      const text = JSON.stringify(held, (_, part: unknown) =>
        typeof part === 'string' ? dollars(part) : part,
      );
      return `${pad}${keyOf(name)}: ${text}\n`;
    })
    .join('');
};

const entriesText = (value: object): string =>
  Object.entries(value)
    .map(([name, held]) => `${JSON.stringify(name)}: ${JSON.stringify(held)}`)
    .join(',\n    ');

export const prettyManifest = (manifest: object): string => {
  const lines = Object.entries(manifest).map(([name, held]) => {
    const text = isRecord(held) ? `{\n    ${entriesText(held)}\n  }` : JSON.stringify(held);
    return `  ${JSON.stringify(name)}: ${text}`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
};
