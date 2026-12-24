// One name for a service, however a file writes it: REDIS_URL, redis-cache and `redis:7`.
import { ALIASES } from './table';

const PUBLIC_PREFIX = /^(?:next-public|nuxt-public|nuxt|vite|public|react-app|expo-public)-/;

// Words at the end that say what of a service is meant, not which one.
const SUFFIXES: ReadonlySet<string> = new Set([
  'api',
  'url',
  'uri',
  'host',
  'key',
  'brokers',
  'endpoint',
  'dsn',
  'addr',
  'address',
]);

const withoutSuffixes = (name: string): string => {
  const words = name.split('-');
  const last = words.findLastIndex((word) => !SUFFIXES.has(word));
  // The first word stays, whatever it says.
  return words.slice(0, Math.max(last, 0) + 1).join('-');
};

export const canon = (name: unknown): string => {
  const dashed = String(name)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9.@/]+/g, '-')
    .split('-')
    .filter(Boolean)
    .join('-');
  const stem = withoutSuffixes(dashed.replace(PUBLIC_PREFIX, ''));
  return ALIASES.get(stem) ?? stem;
};

export const serviceOfImage = (image: string | undefined): string | undefined => {
  const [tagged = ''] = (image ?? '').split('@');
  const [name = ''] = (tagged.split('/').at(-1) ?? '').split(':');
  return ALIASES.get(name.toLowerCase());
};
