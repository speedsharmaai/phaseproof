// The options of `sim run`, which `sim compare` takes too.
import { SimRefusal } from '../environment/refusal';

export const USAGE =
  'usage: phaseproof sim run [--ref base|head] [--before-image <service>=<image>]... ' +
  '[--online] [scenario...]';

const BEFORE_IMAGE = /^([A-Za-z0-9][A-Za-z0-9_.-]*)=([A-Za-z0-9][\w./:@-]*)$/;

export type RunArgs = {
  readonly ref: string;
  // The image each named service uses in the "before" run.
  readonly images: Readonly<Record<string, string>>;
  readonly names: readonly string[];
  readonly online?: true;
};

const refuse = (message: string): never => {
  throw new SimRefusal(message);
};

type Rest = Iterator<string, undefined>;

const withRef = (sofar: RunArgs, rest: Rest): RunArgs => {
  const ref = rest.next().value;
  if (ref !== 'base' && ref !== 'head') return refuse(USAGE);
  return { ...sofar, ref };
};

const withImage = (sofar: RunArgs, rest: Rest): RunArgs => {
  const found = BEFORE_IMAGE.exec(rest.next().value ?? '');
  const [, service = '', image = ''] = found ?? [];
  if (!found || Object.hasOwn(sofar.images, service)) return refuse(USAGE);
  return { ...sofar, images: { ...sofar.images, [service]: image } };
};

const taken = (sofar: RunArgs, arg: string, rest: Rest): RunArgs => {
  if (arg === '--ref') return withRef(sofar, rest);
  if (arg === '--before-image') return withImage(sofar, rest);
  if (arg === '--online') return { ...sofar, online: true };
  if (arg.startsWith('-')) return refuse(USAGE);
  return { ...sofar, names: [...sofar.names, arg] };
};

const refuseMixed = ({ ref, images, online }: RunArgs): void => {
  const hasImages = Object.keys(images).length > 0;
  if (online && (ref === 'base' || hasImages)) {
    refuse(
      '--online runs the code as it is, with the network on. It cannot go with --ref base, ' +
        '--before-image or compare',
    );
  }
  if (hasImages && ref !== 'base') {
    refuse('--before-image says what the "before" run uses, so it goes with --ref base');
  }
};

export const parseRunArgs = (args: readonly string[]): RunArgs => {
  const held: { options: RunArgs } = { options: { ref: 'head', images: {}, names: [] } };
  const rest = args.values();
  // The iterator is shared, so an option takes the word after it.
  for (const arg of rest) Object.assign(held, { options: taken(held.options, arg, rest) });
  refuseMixed(held.options);
  return held.options;
};
