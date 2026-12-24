// The line by which a source file imports a package, in each language.
import { importedAs, type Ecosystem } from '../table';

export const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

const npm = (pkg: string): string =>
  `(?:from\\s*|require\\s*\\(\\s*|import\\s*(?:\\(\\s*)?)['"]${escaped(pkg)}(?:/[^'"]*)?['"]`;

const go = (pkg: string): string =>
  `^\\s*(?:import\\s+)?(?:[\\w.]+\\s+)?"${escaped(pkg)}(?:/[^"]*)?"\\s*$`;

const maven = (pkg: string): string => {
  const [group = ''] = pkg.split(':');
  const imported = importedAs('maven', pkg) ?? importedAs('maven', group) ?? group;
  return `^\\s*import\\s+(?:static\\s+)?${escaped(imported)}\\b`;
};

const composer = (pkg: string): string => {
  const namespace = importedAs('composer', pkg) ?? pkg.split('/')[0] ?? '';
  return `(?:^\\s*use\\s+|new\\s+)\\\\?${escaped(namespace)}\\b`;
};

const gem = (pkg: string): string => `^\\s*require\\s+['"]${escaped(pkg)}(?:/[^'"]*)?['"]`;

// Python is read by its own rules, so it has no pattern here.
const PATTERNS: Readonly<Record<Exclude<Ecosystem, 'pip'>, (pkg: string) => string>> = {
  npm,
  go,
  maven,
  composer,
  gem,
};

export const importPattern = (ecosystem: Ecosystem, pkg: string): RegExp | null =>
  ecosystem === 'pip' ? null : new RegExp(PATTERNS[ecosystem](pkg));

export const pipModule = (pkg: string): string => {
  const lower = pkg.toLowerCase();
  const [module = ''] = (importedAs('pip', lower) ?? lower.replace(/-/g, '_')).split('.');
  return module;
};
