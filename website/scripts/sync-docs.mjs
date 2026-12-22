// Copies the pages under docs/ and the changelog into the site. The copies are not in git: edit docs/, never these.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { BASE, SECTIONS, readHeader } from './pages.mjs';

const REPO = 'https://github.com/speedsharmaai/phaseproof';
const SAMPLE = 'docs/sample-proof';
const PICTURE = /\.(png|jpe?g|gif|svg|webp)$/i;
const MODES = { '#gh-light-mode-only': '{.only-light}', '#gh-dark-mode-only': '{.only-dark}' };
// Left out of the search, where its many short entries came up between the guides.
const CHANGELOG = { title: 'Changelog', description: 'What changed in each phaseproof release.', search: false };
const OUTPUTS = [...SECTIONS.map((s) => s.dir), 'changelog.md', 'public/pictures', 'public/sample-proof'];
// Code is matched first and left as it is, so a link written as an example is never rewritten.
// A run of backticks with no run of the same length after it, in the same paragraph, is ordinary text.
// The last part finds what the site could not check: a raw HTML link and a [name]: address line.
const TOKENS = /(^ {0,3}(`{3,}|~{3,})[\s\S]*?(?:^ {0,3}\2[`~]*[ \t]*$|(?![\s\S]))|(?<!`)(`+)(?!`)(?:[^\n]|\n(?!\n))*?(?<!`)\3(?!`))|\]\(\s*<?([^)\s>]+)>?((?:\s+"[^"]*")?\s*)\)|<(?:a|img|source|video)\b[^>]*\b(?:src|srcset|href)=|^ {0,3}\[[^\]\n]+\]:[ \t]/gm;

const pathOf = (root, rel) => join(root, ...rel.split('/'));

export function lastChange(root, rel, now = new Date()) {
  const git = spawnSync('git', ['log', '-1', '--format=%cI', '--', rel], { cwd: root, encoding: 'utf8' });
  return new Date((git.status === 0 && git.stdout.trim()) || now).toISOString();
}

export function sources(root) {
  const docs = SECTIONS.flatMap(({ dir }) =>
    readdirSync(pathOf(root, `docs/${dir}`))
      .filter((file) => file.endsWith('.md'))
      .sort()
      .map((file) => ({ from: `docs/${dir}/${file}`, to: `${dir}/${file}` })),
  );
  return [...docs, { from: 'CHANGELOG.md', to: 'changelog.md' }];
}

export function header(from, fields) {
  if (from === 'CHANGELOG.md') return CHANGELOG;
  const { title, description, order } = fields;
  if (!title || !description || !/^\d+$/.test(order ?? '')) throw new Error(`${from}: the header needs a title, a description and an order (a number)`);
  if (description.length > 160) throw new Error(`${from}: the description is ${description.length} characters, over the 160 allowed`);
  return { title, description, order: Number(order) };
}

// A percent sign that is not an escape stays as it is, and the link is then reported like any other that finds nothing.
const decoded = (path) => {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
};

// What one link in the page `from` becomes on the site: { url, attrs }.
export function rewrite(link, from, { root, pages, pictures }) {
  if (link.startsWith('#') || link.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(link)) return { url: link, attrs: '' };
  const [, path, anchor] = /^([^#]*)(.*)$/.exec(link);
  const joined = path.startsWith('/') ? path.slice(1) : posix.join(posix.dirname(from), decoded(path));
  const target = posix.normalize(joined || '.').replace(/\/$/, '');
  if (target.startsWith('..') || !existsSync(pathOf(root, target))) throw new Error(`${from}: the link ${link} points at nothing in the repository`);
  if (pages.has(target)) return { url: `/${pages.get(target).replace(/\.md$/, '')}${anchor}`, attrs: '' };
  const folder = statSync(pathOf(root, target)).isDirectory();
  if (!folder && target.startsWith(`${SAMPLE}/`)) {
    // VitePress adds the base to a Markdown link only when it has no target, so it is written here.
    return { url: `${BASE}${encodeURI(target.slice('docs/'.length))}${anchor}`, attrs: '{target="_self"}' };
  }
  if (!folder && PICTURE.test(target)) {
    const name = basename(target);
    if ((pictures.get(name) ?? target) !== target) throw new Error(`${from}: two pictures are called ${name}: ${pictures.get(name)} and ${target}`);
    pictures.set(name, target);
    return { url: `/pictures/${name}`, attrs: MODES[anchor] ?? '' };
  }
  const address = target === '.' ? REPO : `${REPO}/${folder ? 'tree' : 'blob'}/main/${encodeURI(target)}`;
  return { url: `${address}${anchor}`, attrs: '' };
}

export function rewriteLinks(markdown, from, context) {
  return markdown.replace(TOKENS, (match, code, fence, ticks, link, title) => {
    if (code) return match;
    if (!link) throw new Error(`${from}: write ${match}... as a Markdown link or picture, so the site can check it`);
    const { url, attrs } = rewrite(link, from, context);
    return `](${url}${title})${attrs}`;
  });
}

export function syncDocs(root, site) {
  const list = sources(root);
  const context = { root, pages: new Map(list.map((p) => [p.from, p.to])), pictures: new Map() };
  const copies = list.map(({ from, to }) => {
    const { fields, body } = readHeader(readFileSync(pathOf(root, from), 'utf8'));
    const head = Object.entries(header(from, fields)).map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
    // Unquoted, so it reads as a date: VitePress takes no other kind.
    head.push(`lastUpdated: ${lastChange(root, from)}`);
    return { to, text: `---\n${head.join('\n')}\n---\n${rewriteLinks(body, from, context)}` };
  });
  for (const out of OUTPUTS) rmSync(pathOf(site, out), { recursive: true, force: true });
  for (const { to, text } of copies) {
    mkdirSync(dirname(pathOf(site, to)), { recursive: true });
    writeFileSync(pathOf(site, to), text);
  }
  mkdirSync(pathOf(site, 'public/pictures'), { recursive: true });
  for (const [name, target] of context.pictures) cpSync(pathOf(root, target), pathOf(site, `public/pictures/${name}`));
  if (existsSync(pathOf(root, SAMPLE))) cpSync(pathOf(root, SAMPLE), pathOf(site, 'public/sample-proof'), { recursive: true });
  return copies.map((c) => c.to);
}

const isMain = () => Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));

if (isMain()) {
  const site = fileURLToPath(new URL('../', import.meta.url));
  try {
    const copied = syncDocs(join(site, '..'), site);
    console.log(`copied ${copied.length} pages into website/`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
