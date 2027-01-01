// Lines that are only a comment, by the marks of the file's language.
import { extname } from 'node:path';

const SLASHES = ['//', '/*'];
const STAR = /^\*(?:[ /]|\r?$)/;

type Style = {
  readonly endings: string;
  readonly marks: readonly string[];
  readonly hasStar?: boolean;
};

const STYLES: readonly Style[] = [
  {
    endings:
      'js mjs cjs jsx ts mts cts tsx vue svelte java kt kts scala groovy go rs swift dart c h cc ' +
      'cpp hpp cs m mm php proto',
    marks: SLASHES,
    hasStar: true,
  },
  { endings: 'css scss less', marks: SLASHES },
  { endings: 'py rb sh bash zsh pl r ex exs yml yaml toml tf', marks: ['#'] },
  { endings: 'sql lua hs', marks: ['--'] },
  { endings: 'html xml svg vue svelte', marks: ['<!--'] },
];

const stylesOf = (path: string): readonly Style[] => {
  const ending = extname(path).slice(1).toLowerCase();
  return STYLES.filter(({ endings }) => endings.split(' ').includes(ending));
};

export const codeLines = (lines: readonly string[], path: string): readonly string[] => {
  const styles = stylesOf(path);
  const marks = styles.flatMap((style) => style.marks);
  const hasStar = styles.some((style) => style.hasStar);
  return lines.filter((line) => {
    const start = line.trimStart();
    return !(marks.some((mark) => start.startsWith(mark)) || (hasStar && STAR.test(start)));
  });
};
