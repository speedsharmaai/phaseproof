// Test tooling for the proof report: the fake simulation of the sim tests, with browser evidence, set up for `phaseproof proof`.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { browserFake, output, renameApp, type Box, type Output } from './sim-browser-fake';
import { request, scenario, simRig, type Rig, type RigOptions } from './sim-run-fake';
import type { Told } from './bench';

export const PROOF = '**Proof:** required';
const BROWSER_FILES = {
  'sim/browser/package.json': JSON.stringify({ devDependencies: { '@playwright/test': '1.65.2' } }),
  'sim/browser/package-lock.json': JSON.stringify({
    packages: { 'node_modules/@playwright/test': { version: '1.65.2' } },
  }),
  'sim/browser/shots.spec.mjs': '// the test\n',
};

export const ask = (path: string, says: string, extra: object = {}): ReturnType<typeof scenario> =>
  scenario([request(path, { says, expect: { status: 200 }, ...extra })], {
    title: says,
    why: `${says} matters.`,
    manual: [`Open ${path}.`],
  });

// The after run (the third browser container) shows one screenshot that changed, with its difference image.
const shotsOf = (box: Box): Output =>
  output(
    (box.created ?? 0) < 2
      ? undefined
      : [
          {
            name: 'composer',
            file: 'composer.png',
            verdict: box.created === 3 ? 'changed' : 'same',
            ...(box.created === 3 ? { diff: 'composer.diff.png' } : {}),
          },
          { name: 'heading', file: 'heading.png', verdict: 'same' },
        ],
  );

type ProofRigOptions = RigOptions & { readonly browser?: boolean };

export async function proofRig(
  t: Pick<TestContext, 'after'>,
  {
    scenarios = { health: ask('/health', 'The service answers.') },
    scope = PROOF,
    browser = false,
    ...rest
  }: ProofRigOptions = {},
): Promise<Rig> {
  return simRig(t, {
    scope,
    scenarios: browser
      ? {
          ...scenarios,
          shots: scenario(
            [{ kind: 'browser', says: 'Look at the page.', test: 'shots.spec.mjs' }],
            { title: 'The page looks right' },
          ),
        }
      : scenarios,
    ...(browser
      ? { files: { ...BROWSER_FILES, ...rest.files }, fakeOptions: { mutate: renameApp } }
      : {}),
    ...rest,
    ...(browser
      ? {
          wrap: (base, root, signal) =>
            browserFake(base, root, { signal, output: (box) => shotsOf(box) }).fn,
        }
      : {}),
    ...(browser
      ? {
          manifest: {
            services: { web: { health: 'healthcheck' } },
            door: { web: 3000 },
            browser: { playwright: '1.65.2', app: { service: 'web', port: 3000 } },
            ...rest.manifest,
          },
        }
      : {}),
  });
}

export const proof = (rig: Rig, ...args: string[]): Promise<Told> =>
  rig.bench.cliAsync(rig.root, 'proof', ...args);
export const folder = (root: string, phase = '01'): string =>
  join(root, '.phaseproof/proof', `phase-${phase}`);
export const page = (root: string): string =>
  readFileSync(join(folder(root), 'index.html'), 'utf8');
export const assets = (root: string): string[] => readdirSync(join(folder(root), 'assets')).sort();
