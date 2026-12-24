// Gemfile. Gems of groups that the running app does not load count as development ones.
import { gemOf, groupNames, isEnd, type Gem } from './gem-lines';
import type { Dependency, Manifest, Read } from './read';

const GROUP_KEY = /(?:^|[\s,({])[:"']?groups?["']?\s*(?:=>|:(?!:))/;
const NOT_REQUIRED = /\brequire:\s*false\b|:require\s*=>\s*false\b/;

type Block = {
  readonly indent: number;
  readonly isRuntime: boolean;
  // Whether this block, or one around it, is not for the running app.
  readonly isUnloaded: boolean;
};

const enter = (blocks: Block[], line: string, names: string): void => {
  const indent = line.length - line.trimStart().length;
  const isRuntime = /\bdefault\b/.test(names);
  const isUnloaded = !isRuntime || Boolean(blocks.at(-1)?.isUnloaded);
  blocks.push({ indent, isRuntime, isUnloaded });
};

const leave = (blocks: Block[], line: string): void => {
  const indent = line.length - line.trimStart().length;
  if (isEnd(line) && blocks.at(-1)?.indent === indent) blocks.pop();
};

const dependency = ({ pkg, rest }: Gem, line: number, isUnloaded: boolean): Dependency => {
  const isGrouped = GROUP_KEY.test(rest) && !/\bdefault\b/.test(rest);
  return { pkg, line, dev: isGrouped || isUnloaded, noRequire: NOT_REQUIRED.test(rest) };
};

export const readGemfile = (text: string): Read<Manifest> => {
  const blocks: Block[] = [];
  const deps = text.split('\n').flatMap((raw, index) => {
    const line = raw.replace(/\s#.*$/, '');
    const names = groupNames(line);
    if (names === null) leave(blocks, line);
    else enter(blocks, line, names);
    const gem = gemOf(line);
    return gem ? [dependency(gem, index + 1, Boolean(blocks.at(-1)?.isUnloaded))] : [];
  });
  return { value: { name: null, deps }, problems: [] };
};
