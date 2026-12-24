// Which paths stay writable while code is closed.

// A path made of dots and slashes alone would open the whole project.
export const usableDocPath = (path: unknown): path is string =>
  typeof path === 'string' && path.replace(/^[./\\\s]+$/, '') !== '';

export const isDoc = (relativePath: string, docPaths: readonly unknown[]): boolean =>
  relativePath.toLowerCase().endsWith('.md') ||
  docPaths
    .filter(usableDocPath)
    .some((path) => relativePath === path.replace(/\/$/, '') || relativePath.startsWith(path));
