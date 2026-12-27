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

// What one word of the command asks for, with the word after it when it takes one.
type Asked =
  | { readonly ref: string }
  | { readonly image: readonly [service: string, image: string] }
  | { readonly online: true }
  | { readonly name: string };

const askedRef = (rest: Rest): Asked => {
  const ref = rest.next().value;
  if (ref !== 'base' && ref !== 'head') return refuse(USAGE);
  return { ref };
};

const askedImage = (rest: Rest): Asked => {
  const found = BEFORE_IMAGE.exec(rest.next().value ?? '');
  const [, service = '', image = ''] = found ?? [];
  return found ? { image: [service, image] } : refuse(USAGE);
};

const askedBy = (arg: string, rest: Rest): Asked => {
  if (arg === '--ref') return askedRef(rest);
  if (arg === '--before-image') return askedImage(rest);
  if (arg === '--online') return { online: true };
  if (arg.startsWith('-')) return refuse(USAGE);
  return { name: arg };
};

const optionsOf = (asked: readonly Asked[]): RunArgs => {
  const images = asked.flatMap((one) => ('image' in one ? [one.image] : []));
  // A service is given one image.
  if (new Set(images.map(([service]) => service)).size < images.length) refuse(USAGE);
  return {
    ref: asked.flatMap((one) => ('ref' in one ? [one.ref] : [])).at(-1) ?? 'head',
    images: Object.fromEntries(images),
    names: asked.flatMap((one) => ('name' in one ? [one.name] : [])),
    ...(asked.some((one) => 'online' in one) ? { online: true } : {}),
  };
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
  const asked: Asked[] = [];
  const rest = args.values();
  // The iterator is shared, so an option takes the word after it.
  for (const arg of rest) asked.push(askedBy(arg, rest));
  const options = optionsOf(asked);
  refuseMixed(options);
  return options;
};
