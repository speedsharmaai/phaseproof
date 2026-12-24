// The seal check reads every container of the project, the browser's included. On top of it:
// the one mount is the test files, read-only.
import { at } from '../environment/seal-fields';

const READ_ONLY =
  'the sim/browser mount must be read-only, a bind of the test files at /work/tests';

export const mountProblem = (container: unknown): string | null => {
  const held = at(container, 'Mounts') ?? [];
  // Anything but a list of one is refused.
  const mounts: readonly unknown[] = Array.isArray(held) ? held : [];
  if (mounts.length !== 1) {
    return (
      'the browser container must have exactly one mount, the test files, and has ' +
      `${mounts.length}`
    );
  }
  const [mount] = mounts;
  const isRight =
    at(mount, 'Type') === 'bind' &&
    at(mount, 'Destination') === '/work/tests' &&
    at(mount, 'RW') === false;
  return isRight ? null : READ_ONLY;
};
