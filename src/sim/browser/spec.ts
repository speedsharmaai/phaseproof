// What a browser step is: the pinned image, what sim.json says about it, and why one fails.
import type { BrowserSection, Manifest, Viewport } from '../environment/manifest-types';

export class BrowserFail extends Error {
  declare readonly why: string;

  constructor(why: string, message: string) {
    super(message);
    Object.assign(this, { why });
  }
}

// One Playwright release, one image, pinned by version and by the digest of its multi-arch
// index (the same bytes for arm64 and amd64 machines).
export const PINNED = {
  '1.65.2': {
    tag: 'v1.65.2-noble',
    digest: 'sha256:d25b33f3d4d72b7cdc149823ebe8ced8df5d9cd2ceb543cfc92e1bfac071d2e5',
    size: 'about 1 GB to download and about 3.6 GB on disk',
  },
} as const;

export const BROWSER_DIR = 'sim/browser';
export const DEFAULT_SECONDS = 180;
const DEFAULT_VIEWPORTS = { desktop: { width: 1280, height: 720 } } as const;

type Pinned = { readonly tag: string; readonly digest: string; readonly size: string };

const IMAGES: ReadonlyMap<string, Pinned> = new Map(Object.entries(PINNED));

export const pinnedOf = (version: string): Pinned => {
  const pinned = IMAGES.get(version);
  if (!pinned) throw new TypeError(`no browser image is pinned for Playwright ${version}`);
  return pinned;
};

export const isPinned = (version: string): boolean => IMAGES.has(version);

export const unknownVersion = (version: string): string =>
  `sim.json pins Playwright ${version}, and this phaseproof knows the image for ` +
  `${Object.keys(PINNED).join(', ')} only`;

export const imageRef = (version: string): string => {
  const { tag, digest } = pinnedOf(version);
  return `mcr.microsoft.com/playwright:${tag}@${digest}`;
};

export const notHere = (version: string): string =>
  `the browser image ${imageRef(version)} is not on this machine (${pinnedOf(version).size}). ` +
  'Pull it once with phaseproof sim pull-browser: that is a download of this size, and the ' +
  'owner decides';

export type BrowserSpec = {
  readonly version: string;
  readonly mode: 'container' | 'host';
  readonly app: BrowserSection['app'];
  readonly viewports: Readonly<Record<string, Viewport>>;
  // The size a step gets when it names none.
  readonly first: string;
  readonly command?: readonly string[] | undefined;
  readonly seconds: number;
};

export const browserSpec = (manifest: Pick<Manifest, 'browser'>): BrowserSpec | null => {
  const section = manifest.browser;
  if (!section) return null;
  const viewports = section.viewports ?? DEFAULT_VIEWPORTS;
  return {
    version: section.playwright,
    mode: section.mode ?? 'container',
    app: section.app,
    viewports,
    first: String(Object.keys(viewports)[0]),
    command: section.command,
    seconds: section.timeoutSeconds ?? DEFAULT_SECONDS,
  };
};

type Listed = {
  readonly scenario: {
    readonly steps: readonly { readonly kind?: unknown }[];
    readonly cleanup?: readonly { readonly kind?: unknown }[] | undefined;
  };
};

export const usesBrowser = (scenarios: readonly Listed[]): boolean =>
  scenarios.some(({ scenario }) =>
    [...scenario.steps, ...(scenario.cleanup ?? [])].some((step) => step.kind === 'browser'),
  );

// The end of a long log, with secrets hidden before it is cut.
export const lastChars = (
  hide: ((text: string) => string) | undefined,
  text: string,
  max: number,
): string => (text.length > max ? (hide?.(text) ?? text).slice(-max) : text);
