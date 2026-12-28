// What the README and docs tests read out of a Markdown page.
export const fences = (md) =>
  [...md.matchAll(/^ {0,3}```[^\n]*\n([\s\S]*?)^ {0,3}```[ \t]*$/gm)].map((m) => m[1]);
export const withoutFences = (md) =>
  md.replace(/^ {0,3}```[^\n]*\n[\s\S]*?^ {0,3}```[ \t]*$/gm, '');
// A block with "$ " prompts is a transcript: only those lines were typed, the rest is output.
const typed = (block) =>
  /^\$ /m.test(block)
    ? block
        .split('\n')
        .filter((l) => l.startsWith('$ '))
        .join('\n')
    : block;
export const codeText = (md) =>
  [
    ...fences(md).map(typed),
    ...[...withoutFences(md).matchAll(/`([^`\n]+)`/g)].map((m) => m[1]),
  ].join('\n');

export const commandsNamed = (md) => [
  ...new Set(
    [
      ...codeText(md).matchAll(/(?:phaseproof\.mjs["']?|(?<![/\w.-])phaseproof) +([a-z][a-z-]*)/g),
    ].map((m) => m[1]),
  ),
];
export const skillsNamed = (md) => [
  ...new Set([...md.matchAll(/\/phaseproof:([a-z][a-z-]*)/g)].map((m) => m[1])),
];

export const links = (md) => {
  const text = withoutFences(md).replace(/`[^`\n]*`/g, '``');
  return [
    ...text.matchAll(/\]\(\s*<?([^)\s>]+)/g),
    ...text.matchAll(/\b(?:src|srcset|href)\s*=\s*"([^"\s]+)/g),
  ].map((m) => m[1]);
};

// GitHub's heading anchors: lower case, punctuation dropped, spaces to "-", repeats numbered.
export const anchors = (md) => {
  const seen = new Map();
  return [...withoutFences(md).matchAll(/^#{1,6} +(.+?)[ \t#]*$/gm)].map((m) => {
    const slug = m[1]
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

// Where a link points inside this repository: {path, anchor}, or null when it points outside.
export const localTarget = (link, from) => {
  const full = REPO.exec(link);
  if (full) return { path: decodeURIComponent(full[1] ?? '.'), anchor: full[2] ?? '' };
  if (/^[a-z][a-z0-9+.-]*:/i.test(link)) return null;
  const [path, anchor = ''] = link.split('#');
  const base = new URL(from, 'file:///');
  return {
    path: path ? decodeURIComponent(new URL(path, base).pathname.slice(1)) : from,
    anchor: anchor.startsWith('gh-') ? '' : anchor,
  };
};
