// What the owner is told and asked before a run with the network on.
import { createInterface } from 'node:readline/promises';
import { addressesFrom, onlineModel, type Addresses } from '../../environment/online';
import { SimRefusal, WARNING } from '../../environment/refusal';
import type { Fields } from '../../environment/seal-fields';
import { loadManifest } from './manifest';

export const askYes = async (): Promise<boolean> => {
  const question = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^yes$/i.test((await question.question('Type yes to start: ')).trim());
  } finally {
    question.close();
  }
};

export type OnlineIo = {
  readonly terminal?: () => boolean;
  readonly env?: object;
  readonly confirm?: () => boolean | Promise<boolean>;
};

export type Online = {
  readonly addresses: Addresses;
  readonly rewrite: (model: Fields) => Fields;
};

// Prints what the run will do, waits for the owner to type yes, and returns what simUp needs.
export const onlineSetup = async (
  root: string,
  out: (line: string) => void,
  io: OnlineIo = {},
): Promise<Online> => {
  if (!(io.terminal ?? (() => false))()) {
    throw new SimRefusal('--online needs a terminal: the owner types it');
  }
  const manifest = loadManifest(root);
  const addresses = addressesFrom(manifest, io.env ?? process.env);
  out('sim --online: the mocks are off and the network is on. The app is configured to call:');
  for (const [api, address] of Object.entries(addresses)) out(`  ${api}  ${address}`);
  out(`${WARNING}. Nothing limits them to the addresses above.`);
  out(
    'The run is recorded as not sealed and is never proof. Requests carry the keys your ' +
      'environment gives the app.',
  );
  if (!(await (io.confirm ?? askYes)())) throw new SimRefusal('not confirmed, nothing was started');
  return { addresses, rewrite: (model) => onlineModel(model, addresses, manifest) };
};
