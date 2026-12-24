// The sources: API descriptions and the key names of env files.
import type { ConfigFinding } from '../findings';
import { folderOf } from '../folders';
import { readEnv } from '../readers/env';
import { readSpec } from '../readers/spec';
import { unreadLines } from './manifest';

export const specFinding = (file: string, text: string): ConfigFinding => {
  const { value, problems } = readSpec(text);
  const specs = value.map((spec) => ({ file, folder: folderOf(file), spec }));
  return {
    unread: unreadLines(file, problems),
    inputs: [file],
    holding: { kind: 'specs', specs },
  };
};

// Only the names are kept, and an env file is not one of the inputs.
export const envFinding = (file: string, text: string): ConfigFinding => ({
  unread: [],
  inputs: [],
  holding: { kind: 'env', env: { file, folder: folderOf(file), keys: readEnv(text) } },
});
