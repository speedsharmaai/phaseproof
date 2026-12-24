// `--online`: the mocks are off and the network is on, so the run is never sealed.
import { isRecord } from '../../kernel';
import { propertyOf } from '../scenarios/property';
import { SimRefusal } from './refusal';
import type { Manifest } from './manifest-types';

export type Addresses = Readonly<Record<string, string>>;

const urlOf = (text: string): URL | null => (URL.canParse(text) ? new URL(text) : null);

const addressOf = (api: string, key: string | undefined, env: object): string => {
  if (!key) {
    throw new SimRefusal(
      `sim.json says the app reads the ${api} address from no variable (mocks.${api}.env), so ` +
        'there is no real address to call',
    );
  }
  return plainAddress(key, setAddress(api, key, env));
};

const setAddress = (api: string, key: string, env: object): URL => {
  const url = urlOf(String(propertyOf(env, key) ?? ''));
  if (url) return url;
  throw new SimRefusal(
    `${key} is not set to an address in your environment. Set it to the real or sandbox ` +
      `address of ${api} (for example ${key}=https://sandbox.example.com), then run this again`,
  );
};

// An address holds no secret, since phaseproof records every address it prints.
const plainAddress = (key: string, url: URL): string => {
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new SimRefusal(`${key} must be an http or https address`);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new SimRefusal(
      `${key} must be the address only: no user name, password, query or fragment. A key ` +
        'belongs in the header the app sets from its own environment, and phaseproof records ' +
        'every address it prints',
    );
  }
  return `${url.origin}${url.pathname.replace(/\/$/, '')}`;
};

// The address each mocked API really has, from the variable the app reads it from, in the
// owner's environment.
export const addressesFrom = (manifest: Manifest, env: object): Addresses => {
  const found = Object.entries(manifest.mocks ?? {}).map(([api, mock]) => {
    const [key] = Object.values(mock.env ?? {});
    return [api, addressOf(api, key === undefined ? undefined : String(key), env)];
  });
  if (!found.length) {
    throw new SimRefusal('sim.json lists no mocked API, so there is nothing to run online');
  }
  return Object.fromEntries(found);
};

const openNetwork = (network: unknown): unknown => {
  if (!isRecord(network)) return network;
  return Object.fromEntries(Object.entries(network).filter(([key]) => key !== 'internal'));
};

const passThrough = (mock: unknown, address: string): unknown => {
  if (!isRecord(mock)) return mock;
  const kept = Object.entries(mock).filter(([key]) => key !== 'volumes');
  return { ...Object.fromEntries(kept), command: ['--proxy-all', address] };
};

const mapped = (value: unknown, change: (name: string, held: unknown) => unknown): unknown => {
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, held]) => [name, change(name, held)]),
  );
};

// The compose model with the internal flag off and each mock turned into a pass-through to the
// real address, which still keeps the journal.
export const onlineModel = (
  model: Readonly<Record<string, unknown>>,
  addresses: Addresses,
  manifest: Manifest,
): Readonly<Record<string, unknown>> => {
  const real = new Map(
    Object.entries(addresses).map(([api, address]) => [manifest.mocks?.[api]?.service, address]),
  );
  const networks = mapped(model['networks'], (_, network) => openNetwork(network));
  const services = mapped(model['services'], (name, service) => {
    const address = real.get(name);
    return address === undefined ? service : passThrough(service, address);
  });
  return {
    ...model,
    ...(networks === undefined ? {} : { networks }),
    ...(services === undefined ? {} : { services }),
  };
};
