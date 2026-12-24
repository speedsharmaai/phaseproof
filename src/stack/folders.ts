// Folders of the project as paths with forward slashes, `.` for the root.
export const folderOf = (path: string): string =>
  path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.';

export const isRelated = (first: string, second: string): boolean =>
  first === second ||
  first === '.' ||
  second === '.' ||
  first.startsWith(`${second}/`) ||
  second.startsWith(`${first}/`);

export const isWithin = (folder: string, path: string): boolean =>
  folder === '.' || path.startsWith(`${folder}/`);

// The folders above a file that the disk has, the root first.
export const foldersOver = (path: string): readonly string[] => {
  const parts = path.split('/').slice(0, -1);
  return ['.', ...parts.map((_, depth) => parts.slice(0, depth + 1).join('/'))];
};
