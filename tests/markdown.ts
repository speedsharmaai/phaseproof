// What the README and docs tests read out of a Markdown page.
const firstOf = (matches: Iterable<RegExpMatchArray>): string[] =>
  [...matches].map((match) => match[1] ?? '');

export const fences = (md: string): string[] =>
  firstOf(md.matchAll(/^ {0,3}```[^\n]*\n([\s\S]*?)^ {0,3}```[ \t]*$/gm));
export const withoutFences = (md: string): string =>
  md.replace(/^ {0,3}```[^\n]*\n[\s\S]*?^ {0,3}```[ \t]*$/gm, '');
// A block with "$ " prompts is a transcript: only those lines were typed, the rest is output.
const typed = (block: string): string =>
  /^\$ /m.test(block)
    ? block
        .split('\n')
        .filter((l) => l.startsWith('$ '))
        .join('\n')
    : block;
export const codeText = (md: string): string =>
  [...fences(md).map(typed), ...firstOf(withoutFences(md).matchAll(/`([^`\n]+)`/g))].join('\n');

export const commandsNamed = (md: string): string[] => [
  ...new Set(
    firstOf(
      codeText(md).matchAll(/(?:phaseproof\.mjs["']?|(?<![/\w.-])phaseproof) +([a-z][a-z-]*)/g),
    ),
  ),
];
export const skillsNamed = (md: string): string[] => [
  ...new Set(firstOf(md.matchAll(/\/phaseproof:([a-z][a-z-]*)/g))),
];

export const links = (md: string): string[] => {
  const text = withoutFences(md).replace(/`[^`\n]*`/g, '``');
  return firstOf([
    ...text.matchAll(/\]\(\s*<?([^)\s>]+)/g),
    ...text.matchAll(/\b(?:src|srcset|href)\s*=\s*"([^"\s]+)/g),
  ]);
};

// GitHub's heading anchors: lower case, punctuation dropped, spaces to "-", repeats numbered.
export const anchors = (md: string): string[] => {
  const seen = new Map<string, number>();
  return firstOf(withoutFences(md).matchAll(/^#{1,6} +(.+?)[ \t#]*$/gm)).map((heading) => {
    const slug = heading
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_ -]/gu, '')
      .replaceAll(' ', '-');
    const n = seen.get(slug) ?? 0;
    seen.set(slug, n + 1);
    return n ? `${slug}-${n}` : slug;
  });
};

const REPO =
  /^https:\/\/(?:github\.com\/speedsharmaai\/phaseproof\/(?:blob|raw|tree)\/main|raw\.githubusercontent\.com\/speedsharmaai\/phaseproof\/main)(?:\/([^?#]*))?(?:\?[^#]*)?(?:#(.*))?$/;

type Target = { readonly path: string; readonly anchor: string };

// Where a link points inside this repository: {path, anchor}, or null when it points outside.
export const localTarget = (link: string, from: string): Target | null => {
  const full = REPO.exec(link);
  if (full) return { path: decodeURIComponent(full[1] ?? '.'), anchor: full[2] ?? '' };
  if (/^[a-z][a-z0-9+.-]*:/i.test(link)) return null;
  const [path = '', anchor = ''] = link.split('#');
  const base = new URL(from, 'file:///');
  return {
    path: path ? decodeURIComponent(new URL(path, base).pathname.slice(1)) : from,
    anchor: anchor.startsWith('gh-') ? '' : anchor,
  };
};
