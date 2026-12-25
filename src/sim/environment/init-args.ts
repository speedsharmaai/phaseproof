// The arguments of `sim init`: --mock <api>=<openapi file>@<service>.<ENV_KEY>, any number.
export class InitRefusal extends Error {}

export const refuseInit = (message: string): never => {
  throw new InitRefusal(message);
};

export type MockArg = {
  readonly api: string;
  readonly spec: string;
  // The service that is told the mock's address, and by which variable.
  readonly service: string | undefined;
  readonly envKey: string | undefined;
};

const USAGE = 'usage: phaseproof sim init [--mock <api>=<openapi file>@<service>.<ENV_KEY>]...';
const MOCK = /^([A-Za-z0-9_-]+)=([^@]+?)(?:@(.+)\.([A-Za-z_]\w*))?$/;

const mockOf = (flag: string | undefined, value: string | undefined): MockArg => {
  const match = flag === '--mock' ? MOCK.exec(value ?? '') : null;
  if (!match) return refuseInit(USAGE);
  const [, api = '', spec = '', service, envKey] = match;
  return { api, spec, service, envKey };
};

export const parseMocks = (args: readonly string[]): readonly MockArg[] =>
  Array.from({ length: Math.ceil(args.length / 2) }, (_, index) =>
    mockOf(args[index * 2], args[index * 2 + 1]),
  );
