import type { CheckResult } from '../gate';

export const listed = (paths: readonly unknown[], max = 10): string => {
  const more = paths.length > max ? ` and ${paths.length - max} more` : '';
  return `${paths.slice(0, max).join(', ')}${more}`;
};

const indent = (text: string): string =>
  text
    .split('\n')
    .map((line) => `      ${line}`)
    .join('\n');

const checkLine = ({ code, cmd, ms, tail }: CheckResult): string => {
  const failed = code !== 0 && tail ? `\n${indent(tail)}` : '';
  return `  ${code === 0 ? 'ok  ' : 'FAIL'} ${cmd} (${ms} ms)${failed}`;
};

export const describe = (results: readonly CheckResult[]): string =>
  results.map(checkLine).join('\n');
