// What doctor says about Docker, worded from what the machine answered.
export type Diagnostic = { readonly level: 'ok' | 'warn'; readonly text: string };

export const warn = (text: string): Diagnostic => ({ level: 'warn', text });
export const ok = (text: string): Diagnostic => ({ level: 'ok', text });

export const MIN_COMPOSE = [2, 18, 0];
const ARCH: Readonly<Record<string, string>> = { x86_64: 'amd64', aarch64: 'arm64' };

export const atLeast = (version: string, minimum: readonly number[]): boolean => {
  const got = version.split('.').map(Number);
  const differs = minimum.findIndex((wanted, at) => (got[at] ?? 0) !== wanted);
  return differs === -1 || (got[differs] ?? 0) > (minimum[differs] ?? 0);
};

export const chipName = (architecture: string): string => ARCH[architecture] ?? architecture;

export const composeDiagnostic = (answered: boolean, version: string): Diagnostic => {
  if (!answered) return warn('the docker compose plugin was not found. Install Docker Compose v2');
  if (atLeast(version, MIN_COMPOSE)) return ok(`docker compose ${version}`);
  return warn(
    `docker compose ${version} is older than ${MIN_COMPOSE.join('.')}, the oldest phaseproof ` +
      'has been run against. Update Docker',
  );
};
