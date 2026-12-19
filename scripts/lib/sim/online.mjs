import { createInterface } from 'node:readline/promises';
import { SimRefusal, WARNING } from './run.mjs';
import { loadManifest } from './manifest.mjs';

export async function askYes() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^yes$/i.test((await rl.question('Type yes to start: ')).trim());
  } finally {
    rl.close();
  }
}

// The address each mocked API really has, from the variable the app reads it from, in the owner's environment.
export function addressesFrom(manifest, env) {
  const found = {};
  for (const [api, mock] of Object.entries(manifest.mocks ?? {})) {
    const key = Object.values(mock.env ?? {})[0];
    if (!key) throw new SimRefusal(`sim.json says the app reads the ${api} address from no variable (mocks.${api}.env), so there is no real address to call`);
    let url;
    try {
      url = new URL(env[key] ?? '');
    } catch {
      throw new SimRefusal(`${key} is not set to an address in your environment. Set it to the real or sandbox address of ${api} (for example ${key}=https://sandbox.example.com), then run this again`);
    }
    if (!['http:', 'https:'].includes(url.protocol)) throw new SimRefusal(`${key} must be an http or https address`);
    if (url.username || url.password || url.search || url.hash) throw new SimRefusal(`${key} must be the address only: no user name, password, query or fragment. A key belongs in the header the app sets from its own environment, and phaseproof records every address it prints`);
    found[api] = `${url.origin}${url.pathname.replace(/\/$/, '')}`;
  }
  if (!Object.keys(found).length) throw new SimRefusal('sim.json lists no mocked API, so there is nothing to run online');
  return found;
}

// The compose model with the internal flag off and each mock turned into a pass-through to the real address, which still keeps the journal.
export function onlineModel(model, addresses, manifest) {
  for (const net of Object.values(model.networks ?? {})) delete net.internal;
  for (const [api, address] of Object.entries(addresses)) {
    const mock = model.services?.[manifest.mocks[api].service];
    if (!mock) continue;
    delete mock.volumes;
    mock.command = ['--proxy-all', address];
  }
}

// Prints what the run will do, waits for the owner to type yes, and returns what simUp and runOnce need: the addresses and the model rewrite.
export async function onlineSetup(root, out, io = {}) {
  if (!(io.terminal ?? (() => false))()) throw new SimRefusal('--online needs a terminal: the owner types it');
  const manifest = loadManifest(root);
  const addresses = addressesFrom(manifest, io.env ?? process.env);
  out('sim --online: the mocks are off and the network is on. The app is configured to call:');
  for (const [api, address] of Object.entries(addresses)) out(`  ${api}  ${address}`);
  out(`${WARNING}. Nothing limits them to the addresses above.`);
  out('The run is recorded as not sealed and is never proof. Requests carry the keys your environment gives the app.');
  if (!(await (io.confirm ?? askYes)())) throw new SimRefusal('not confirmed, nothing was started');
  return { addresses, rewrite: (model) => onlineModel(model, addresses, manifest) };
}
