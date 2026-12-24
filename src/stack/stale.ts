// Which inputs of a saved map have changed since it was written.
export type Staleness = {
  // The saved map cannot be trusted to say what its inputs were.
  readonly damaged: boolean;
  readonly changed: string[];
  readonly deleted: string[];
};

// A path inside the project, so that a saved map cannot have other files looked at.
export const isInsidePath = (path: unknown): path is string =>
  typeof path === 'string' &&
  path !== '' &&
  !path.startsWith('/') &&
  !/^[A-Za-z]:/.test(path) &&
  !path.split(/[\\/]/).includes('..');
