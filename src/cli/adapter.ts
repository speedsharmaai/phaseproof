import { HOSTS, type Adapter } from '../hosts';

const ADAPTERS: Readonly<Record<string, Adapter>> = HOSTS;

// The name comes from the command line: one that is no host has no adapter, or one that cannot
// read anything, and either way the hook says nothing.
export const adapterFor = (host: string): Adapter | undefined => ADAPTERS[host];
