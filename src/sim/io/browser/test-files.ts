// The Playwright in the test files and the one the image carries must be the same release, or the
// browser does not launch. Checked before any docker call.
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { attempt, parseJson } from '../../../kernel';
import { BROWSER_DIR, BrowserFail, isPinned, pinnedOf, unknownVersion } from '../../browser/spec';
import { propertyOf } from '../../scenarios/property';

const MAX_JSON = 1024 * 1024;

const readText = (path: string, what: string): string => {
  const read = attempt(() => {
    if (lstatSync(path).size > MAX_JSON) {
      throw new BrowserFail('files', `${what} is larger than 1 MB`);
    }
    return readFileSync(path, 'utf8');
  });
  if (read.ok) return read.value;
  if (read.error instanceof BrowserFail) throw read.error;
  throw new BrowserFail('files', `${what} was not found`);
};

const readSmallJson = (root: string, file: string): unknown => {
  const what = `${BROWSER_DIR}/${file}`;
  const text = readText(join(root, BROWSER_DIR, file), what);
  const parsed = attempt(() => parseJson(text));
  if (!parsed.ok) throw new BrowserFail('files', `${what} is not valid JSON`);
  return parsed.value;
};

const askedBy = (manifest: unknown): unknown =>
  propertyOf(propertyOf(manifest, 'devDependencies'), '@playwright/test') ??
  propertyOf(propertyOf(manifest, 'dependencies'), '@playwright/test');

const lockedBy = (lock: unknown): unknown =>
  propertyOf(propertyOf(propertyOf(lock, 'packages'), 'node_modules/@playwright/test'), 'version');

export const checkFiles = (root: string, version: string): void => {
  if (!isPinned(version)) throw new BrowserFail('version', unknownVersion(version));
  if (existsSync(join(root, BROWSER_DIR, 'node_modules'))) {
    throw new BrowserFail(
      'files',
      `${BROWSER_DIR}/node_modules exists. The browser image installs its own packages from ` +
        'the lockfile, and a folder from this machine would hide them: remove it',
    );
  }
  const asked = askedBy(readSmallJson(root, 'package.json'));
  if (asked !== version) {
    throw new BrowserFail(
      'version',
      `${BROWSER_DIR}/package.json asks for @playwright/test ${String(asked ?? 'nothing')}, ` +
        `but sim.json pins Playwright ${version} (image ${pinnedOf(version).tag}). Use exactly ` +
        `${version} in both`,
    );
  }
  const locked = lockedBy(readSmallJson(root, 'package-lock.json'));
  if (locked !== version) {
    throw new BrowserFail(
      'version',
      `${BROWSER_DIR}/package-lock.json locks @playwright/test ${String(locked ?? 'nothing')}, ` +
        `not ${version}. Run npm install --package-lock-only in ${BROWSER_DIR}`,
    );
  }
};
