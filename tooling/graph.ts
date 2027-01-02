// The rules of docs/code-rules.md on who may import whom, over a map of files to what they import.
// Paths are from the repository root, with forward slashes.

// Bottom first. `lib` is the JavaScript that is not sorted into folders yet: it may use every
// converted folder, and only the entry files may use it.
export const LAYERS: readonly string[] = [
  'kernel',
  'phase',
  'gate',
  'stack',
  'reviews',
  'affected',
  'unnoticed',
  'sim',
  'proof',
  'install',
  'hosts',
  'closing',
  'cli',
  'lib',
  'entries',
];

// Not converted yet: the lint config leaves these out, and they may import upwards and in circles
// among themselves. A section that converts a folder takes it off the list.
export const JAVASCRIPT_FOLDERS: readonly string[] = ['cli', 'lib'];

const FORBIDDEN_FOLDERS: readonly string[] = ['utils', 'helpers', 'common', 'misc'];

export type Graph = ReadonlyMap<string, ReadonlySet<string>>;

type Edge = readonly [from: string, to: string];

const folderOf = (file: string): string => file.split('/')[1] ?? '';

const isConverted = (file: string): boolean =>
  file.endsWith('.ts') || !JAVASCRIPT_FOLDERS.includes(folderOf(file));

const isPublic = (file: string): boolean => /^src\/[^/]+\/(io\/)?index\.ts$/.test(file);

const isAtTheEdge = (file: string): boolean =>
  file.includes('/io/') || folderOf(file) === 'entries';

const goesUp = ([from, to]: Edge): boolean =>
  isConverted(from) &&
  folderOf(from) !== folderOf(to) &&
  LAYERS.indexOf(folderOf(to)) > LAYERS.indexOf(folderOf(from));

const leavesSource = ([, to]: Edge): boolean => !to.startsWith('src/');

const skipsIndex = ([from, to]: Edge): boolean =>
  !leavesSource([from, to]) && isConverted(to) && folderOf(from) !== folderOf(to) && !isPublic(to);

const reachesOutside = ([from, to]: Edge): boolean =>
  isConverted(from) && !isAtTheEdge(from) && to.includes('/io/');

const EDGE_RULES: readonly (readonly [(edge: Edge) => boolean, string])[] = [
  [leavesSource, 'leaves src/'],
  [goesUp, 'goes up to a folder above it'],
  [skipsIndex, "skips that folder's index.ts"],
  [reachesOutside, 'reaches io/ from a file that is not at an edge'],
];

const edgeProblems = (graph: Graph): readonly string[] => {
  const edges = [...graph].flatMap(([from, targets]) => [...targets].map((to): Edge => [from, to]));
  return edges.flatMap((edge) =>
    EDGE_RULES.filter(([breaks]) => breaks(edge)).map(
      ([, what]) => `${edge[0]} -> ${edge[1]}: ${what}`,
    ),
  );
};

const reachable = (graph: Graph, start: string): ReadonlySet<string> => {
  const found = new Set(graph.get(start));
  // A Set is visited in the order things were added, including those added on the way.
  for (const file of found) for (const next of graph.get(file) ?? []) found.add(next);
  return found;
};

const cycleProblems = (graph: Graph): readonly string[] => {
  const reach = new Map([...graph.keys()].map((file) => [file, reachable(graph, file)]));
  const cycleOf = (file: string): readonly string[] =>
    [...(reach.get(file) ?? [])].filter((other) => reach.get(other)?.has(file)).sort();
  const cycles = new Set(
    [...graph.keys()]
      .map(cycleOf)
      .filter((files) => files.some(isConverted))
      .map((files) => files.join(', ')),
  );
  return [...cycles].map((files) => `import cycle: ${files}`);
};

const folderProblems = (files: readonly string[]): readonly string[] => {
  const folders = new Set(
    files.flatMap((file) => {
      const parts = file.split('/').slice(0, -1);
      return parts.map((_, depth) => parts.slice(0, depth + 1).join('/'));
    }),
  );
  return [...folders].flatMap((folder) => {
    const [, top, ...rest] = folder.split('/');
    const name = rest.at(-1) ?? top ?? '';
    if (FORBIDDEN_FOLDERS.includes(name)) return [`${folder}: a folder may not be called ${name}`];
    const isUnplaced = top !== undefined && rest.length === 0 && !LAYERS.includes(top);
    return isUnplaced ? [`${folder}: the order in tooling/graph.ts does not name this folder`] : [];
  });
};

// Any other kind of file would be neither linted nor read for its imports.
const kindProblems = (files: readonly string[]): readonly string[] =>
  files.flatMap((file) => {
    if (/\.(ts|json)$/.test(file)) return [];
    const isOldSource = file.endsWith('.mjs') && JAVASCRIPT_FOLDERS.includes(folderOf(file));
    return isOldSource ? [] : [`${file}: a converted folder holds only .ts and .json files`];
  });

export const graphProblems = (graph: Graph): readonly string[] => [
  ...kindProblems([...graph.keys()]),
  ...folderProblems([...graph.keys()]),
  ...edgeProblems(graph),
  ...cycleProblems(graph),
];
