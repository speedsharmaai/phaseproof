import { canonicalJson, sha256 } from '../../kernel';
import type { Settings } from './settings';

// What `allow` signs: any change to the settings needs the owner again.
export const settingsHash = (settings: Settings): string => {
  const written = canonicalJson(settings);
  // Only a value JSON cannot write gives nothing, and nothing may be signed for it.
  if (written === undefined) throw new TypeError('these are not the settings of a provider');
  return sha256(written);
};

export const where = (settings: Settings): string =>
  settings.kind === 'http'
    ? settings.baseUrl.replace(/(?<!\/)\/+$/, '')
    : settings.command.join(' ');

export const hostOf = (settings: Settings): string | undefined =>
  settings.kind === 'http' ? new URL(settings.baseUrl).host : settings.command[0];

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

export const isLocalHost = (settings: Settings): boolean =>
  settings.kind === 'http' && LOCAL_HOSTS.includes(new URL(settings.baseUrl).hostname);

export const sees = (settings: Settings): string => {
  if (settings.kind !== 'http') {
    return (
      'It runs in your project folder and can read every file in it, including files that look ' +
      'like secrets.'
    );
  }
  const here = isLocalHost(settings) ? ' (this computer)' : '';
  return (
    'It will receive the phase docs and the diff, without files that look like secrets, at ' +
    `${hostOf(settings)}${here}.`
  );
};
