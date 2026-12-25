// sim/sim.json as the code reads it, once checkManifest has found no problem in it. Keys it does
// not know are left where they are.
export const MANIFEST = 'sim/sim.json';
export const OVERLAY = 'sim/compose.sim.yml';
export const DOOR = 'door';

export const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

export type Health = 'healthcheck' | 'exit0';

export type MockEntry = {
  readonly service: string;
  readonly port: number;
  readonly spec?: string;
  // Service name to the environment key the app reads the address from.
  readonly env?: Readonly<Record<string, string>>;
};

export type NoiseRule = {
  readonly scenario: string;
  readonly capture: string;
  readonly field: string;
  readonly rule: 'ignore' | 'any-id' | 'sort';
  readonly by?: string;
};

export type Viewport = { readonly width: number; readonly height: number };

export type BrowserSection = {
  readonly playwright: string;
  readonly app: { readonly service: string; readonly port: number };
  readonly viewports?: Readonly<Record<string, Viewport>>;
  readonly mode?: 'container' | 'host';
  readonly command?: readonly string[];
  readonly timeoutSeconds?: number;
};

export type Manifest = {
  readonly version: 1;
  readonly name: string;
  readonly compose?: readonly string[];
  readonly overlay?: string;
  readonly timeoutSeconds?: number;
  readonly services: Readonly<Record<string, { readonly health: Health }>>;
  readonly door: Readonly<Record<string, number>>;
  readonly mocks?: Readonly<Record<string, MockEntry>>;
  readonly noise?: readonly NoiseRule[];
  readonly redact?: readonly string[];
  readonly browser?: BrowserSection;
};

export type Problem = { readonly key: string; readonly message: string };

export const problem = (key: string, message: string): Problem => ({ key, message });

export class ManifestError extends Error {}

export const isPort = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 65535;

export const isWholeFrom = (value: unknown, from: number, to: number): boolean =>
  typeof value === 'number' && Number.isInteger(value) && value >= from && value <= to;

export const formatProblems = (problems: readonly Problem[]): string =>
  problems.map((found) => `${MANIFEST}: ${found.key}: ${found.message}`).join('\n');
