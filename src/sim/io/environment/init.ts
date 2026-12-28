// `sim init`: a first sim/ folder, from the compose file or the stack scan, never over one there.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { isRecord, parseJson } from '../../../kernel';
import { LONG_RECORD, readJson } from '../../../kernel/io';
import { ppPath } from '../../../phase';
import { closedState } from '../../../gate/io';
import type { Closed } from '../../../gate';
import { InitRefusal, parseMocks, refuseInit, type MockArg } from '../../environment/init-args';
import {
  manifestOf,
  manifestText,
  overlayText,
  unmockedNotes,
  type Parts,
} from '../../environment/init-files';
import { handNote, withMock } from '../../environment/init-mocks';
import { fromCompose, fromStack, type Drafted } from '../../environment/init-services';
import { checkManifest } from '../../environment/manifest';
import { formatProblems, MANIFEST, OVERLAY } from '../../environment/manifest-types';
import { propertyOf } from '../../scenarios/property';
import { parseSpec } from '../../scenarios/spec';
import { stubsFromSpec, type Stub } from '../../scenarios/stubs';
import { writeStubs } from '../scenarios/stubs';
import type { Docker } from './docker';

const COMPOSE_FILES = ['docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml'];

type Setup = { readonly root: string; readonly docker: Docker };

type Stack = { readonly entries: readonly unknown[]; readonly candidates: unknown };

const readStack = (root: string): Stack => {
  const stack = readJson(ppPath(root, 'stack.json'), null, LONG_RECORD);
  const entries = propertyOf(stack, 'entries');
  if (!Array.isArray(entries)) {
    return refuseInit(
      '.phaseproof/stack.json was not found. Run phaseproof stack first, so init knows what ' +
        'the project talks to',
    );
  }
  return { entries, candidates: propertyOf(stack, 'candidates') ?? [] };
};

// The keys whose values are hidden in a stub. A scan that does not give them stops the run.
const secretNames = ({ candidates }: Stack): readonly string[] => {
  if (!Array.isArray(candidates)) throw new TypeError('the stack scan lists no candidates');
  return candidates.map((candidate: unknown) => {
    const key = propertyOf(candidate, 'key');
    if (typeof key !== 'string') throw new TypeError('the stack scan lists a key with no name');
    return key;
  });
};

const composeModel = ({ root, docker }: Setup, file: string): object => {
  const args = ['compose', '--project-directory', root, '-f', join(root, file)];
  const result = docker.sync([...args, 'config', '--format', 'json']);
  if (result.status !== 0) {
    refuseInit(
      `docker could not read ${file}: ${result.stderr.trim().split('\n').slice(-3).join(' ')}. ` +
        'Fix that file, or start Docker if it is not running',
    );
  }
  const services = propertyOf(parseJson(result.stdout), 'services') ?? {};
  return isRecord(services) ? services : {};
};

const stubsOf = (root: string, { api, spec }: MockArg): readonly Stub[] => {
  const file = join(root, spec);
  if (!existsSync(file) || spec.split(/[\\/]/).includes('..')) {
    refuseInit(`the spec ${spec} for ${api} is not a file inside the project`);
  }
  try {
    return stubsFromSpec(parseSpec(readFileSync(file, 'utf8')));
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new InitRefusal(`cannot read ${spec}: ${why}`, { cause: error });
  }
};

type Mocked = Pick<Drafted, 'notes'> & Pick<Parts, 'services' | 'overlay'>;

// Each mock's stubs are written as it is read.
const addMock =
  (setup: Setup, stack: Stack, file: string | undefined) =>
  (sofar: Mocked, mock: MockArg): Mocked => {
    const stubs = stubsOf(setup.root, mock);
    if (!stubs.length) {
      refuseInit(`${mock.spec} lists no operations, so there is nothing to mock for ${mock.api}`);
    }
    const overlay = withMock(asServices(sofar.overlay), mock);
    const notes = [...sofar.notes, ...handNote(overlay, mock, file)];
    writeStubs(join(setup.root, 'sim', 'mocks', mock.api), stubs, secretNames(stack));
    const services = { ...sofar.services, [`mock-${mock.api}`]: { health: 'healthcheck' } };
    return { services, overlay, notes };
  };

const asServices = (overlay: Parts['overlay']): Parameters<typeof withMock>[0] =>
  Object.fromEntries(
    Object.entries(overlay).map(([name, service]) => [name, isRecord(service) ? service : {}]),
  );

type Drawn = Parts & { readonly notes: readonly string[] };

const draw = (setup: Setup, stack: Stack, mocks: readonly MockArg[]): Drawn => {
  const { root } = setup;
  const file = COMPOSE_FILES.find((name) => existsSync(join(root, name)));
  const drafted = file ? fromCompose(composeModel(setup, file), file) : fromStack(stack.entries);
  const first: Mocked = {
    services: Object.fromEntries(drafted.services),
    overlay: Object.fromEntries(drafted.overlay),
    notes: drafted.notes,
  };
  const mocked = mocks.reduce(addMock(setup, stack, file), first);
  const door = Object.fromEntries(drafted.door);
  const noDoor =
    'no service publishes a port, so door is empty: name the service and port the host should ' +
    'reach in sim.json';
  const notes = [
    ...mocked.notes,
    ...unmockedNotes(stack.entries, mocks),
    ...(Object.keys(door).length ? [] : [noDoor]),
  ];
  return { ...mocked, folder: basename(root), file, door, mocks, notes };
};

const write = ({ root }: Setup, drawn: Drawn, out: (line: string) => void): void => {
  const manifest = manifestOf(drawn);
  mkdirSync(dirname(join(root, OVERLAY)), { recursive: true });
  writeFileSync(join(root, OVERLAY), overlayText(drawn));
  writeFileSync(join(root, MANIFEST), manifestText(manifest));
  const apis = drawn.mocks.map((mock) => mock.api).join(', sim/mocks/');
  const stubs = drawn.mocks.length ? ` and stubs under sim/mocks/${apis}` : '';
  out(`wrote ${MANIFEST}, ${OVERLAY}${stubs}`);
  for (const note of drawn.notes) out(`  note: ${note}`);
  const problems = checkManifest(manifest);
  if (problems.length) out(`${formatProblems(problems)}\nsim up refuses until these are fixed.`);
  else out('next: read sim/, then run phaseproof sim up');
};

// Answers the gate's reason when code is closed, and writes nothing then.
export const initSim = (
  setup: Setup,
  args: readonly string[],
  out: (line: string) => void,
): Closed | null => {
  const closed = closedState(setup.root);
  if (closed) return closed;
  if (existsSync(join(setup.root, 'sim'))) {
    refuseInit(
      'sim/ already exists, so nothing was written. Init never overwrites it; remove the folder ' +
        'first if you want a fresh start',
    );
  }
  const stack = readStack(setup.root);
  write(setup, draw(setup, stack, parseMocks(args)), out);
  return null;
};
