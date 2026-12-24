// Which source a configuration file belongs to, and what that source finds in it.
import type { ConfigFinding } from '../findings';
import { isEnvFile, manifestKind } from '../names';
import { capText, LONG_LINES } from '../text';
import { Unreadable } from '../yaml';
import { composeFinding, helmFinding, kubeFinding } from './deploy';
import { envFinding, specFinding } from './described';
import { isReadWhole, manifestFinding } from './manifest';

const NOTHING: ConfigFinding = { unread: [], inputs: [] };

const isCompose = (name: string, text: string): boolean =>
  /^(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml$/i.test(name) ||
  (!/^values/i.test(name) && /^services[ \t]*:/m.test(text) && !/^apiVersion[ \t]*:/m.test(text));

const isKube = (text: string): boolean =>
  /^apiVersion[ \t]*:/m.test(text) && /^kind[ \t]*:/m.test(text);

// A YAML file is told apart by what it holds.
const yamlFinding = (file: string, name: string, text: string): ConfigFinding => {
  if (/^(?:openapi|swagger|asyncapi)[ \t]*:/m.test(text)) return specFinding(file, text);
  if (isCompose(name, text)) return composeFinding(file, text);
  if (/^values.*\.ya?ml$/i.test(name)) return helmFinding(file, text);
  return isKube(text) ? kubeFinding(file, text) : NOTHING;
};

const found = (file: string, name: string, text: string): ConfigFinding => {
  if (isEnvFile(name)) return envFinding(file, text);
  const kind = manifestKind(name);
  return kind ? manifestFinding(file, kind, text) : yamlFinding(file, name, text);
};

// A file that cannot be read at all is noted, and nothing of it is kept.
const attempted = (file: string, name: string, text: string): ConfigFinding => {
  try {
    return found(file, name, text);
  } catch (error) {
    if (!(error instanceof Unreadable)) throw error;
    return { unread: [{ file, reason: error.message }], inputs: [] };
  }
};

export const configFinding = (file: string, text: string): ConfigFinding => {
  const name = file.slice(file.lastIndexOf('/') + 1);
  const capped = isReadWhole(manifestKind(name)) ? { text, isLong: false } : capText(text);
  const finding = attempted(file, name, capped.text);
  if (!capped.isLong) return finding;
  return { ...finding, unread: [{ file, reason: LONG_LINES }, ...finding.unread] };
};
