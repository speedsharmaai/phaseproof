// Takes the text of here-documents out of a command: it is data for a program, not words the shell
// runs. Quotes are not looked at, and only the first one on a line counts.
const HEREDOC = /(?<!<)<<(?!<)(-?)\s*(['"]?)([A-Za-z_][\w-]*)\2/;

// Reads on to the closing line and answers what follows the delimiter there. Null when there is no
// closing line, which leaves nothing more to read.
const afterBody = (
  lines: Iterable<string>,
  [, dash, , delimiter = '']: string[],
): string | null => {
  for (const line of lines) {
    if ((dash ? line.trim() : line) === delimiter) {
      return line.slice(line.indexOf(delimiter) + delimiter.length);
    }
  }
  return null;
};

export const withoutHeredocs = (text: string): string => {
  const lines = text.split('\n').values();
  const kept: string[] = [];
  for (const line of lines) {
    kept.push(line);
    const opening = HEREDOC.exec(line);
    const rest = opening ? afterBody(lines, opening) : null;
    if (rest !== null) kept.push(rest);
  }
  return kept.join('\n');
};
