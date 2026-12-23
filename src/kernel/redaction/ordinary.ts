import { readOrDefault } from '../results';

// The one exception to "every env value of 6 characters or more is a pattern": an ordinary setting
// under an ordinary name. Both halves must hold, so anything that is named like a secret, or is not
// one of these exact values, is still hidden.
const SECRET_NAME =
  /secret|pass|pwd|pswd|bearer|hmac|auth|cred|cookie|sig|salt|private|session|dsn|otp/i;

// These are inside other words too (shipping, keyspace, tokenizer), so they count only where a
// word of the name ends.
const SECRET_WORD =
  /(?:key|token|pin|pw)(?:s|id|ids|code|file|path|value|val|hash|store|pair|str|string|data|num|number|b64|base64|ring|phrase|material|hex|pairs|prod|dev|test|live)?(?:v?\d+)?$/i;
const NAME_PARTS = /[_.-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/;

const ORDINARY: ReadonlySet<string> = new Set([
  'production',
  'development',
  'staging',
  'testing',
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  'enabled',
  'disabled',
  'warning',
  'verbose',
  'silent',
  'console',
]);

export const isSecretName = (name: string): boolean =>
  SECRET_NAME.test(name) || name.split(NAME_PARTS).some((part) => SECRET_WORD.test(part));

const PLAIN_PROTOCOLS = ['http:', 'https:', 'redis:', 'amqp:', 'mongodb:'];

const namesOnlyTheServer = (url: URL): boolean =>
  ![url.username, url.password, url.search, url.hash].some(Boolean) &&
  ['', '/'].includes(url.pathname);

// An address with nothing in it but where the server is, on this machine or in the simulation.
const isLocalAddress = (value: string, services: readonly string[]): boolean => {
  const url = readOrDefault(() => new URL(value), null);
  if (!url || !PLAIN_PROTOCOLS.includes(url.protocol)) return false;
  const isHere = services.includes(url.hostname) || url.hostname === 'localhost';
  return isHere && namesOnlyTheServer(url);
};

export const ordinary = (
  name: string,
  value: string,
  services: readonly string[] = [],
): boolean => {
  if (isSecretName(name)) return false;
  return ORDINARY.has(value) || services.includes(value) || isLocalAddress(value, services);
};
