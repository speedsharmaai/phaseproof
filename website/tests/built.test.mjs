// Checks on the built pages. Run after `pnpm build`; the plugin's own test run never does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../.vitepress/dist/', import.meta.url));
const DOCS = fileURLToPath(new URL('../../docs/', import.meta.url));
const BASE = '/phaseproof/';
const SITE = `https://speedsharmaai.github.io${BASE}`;
const LOADED_LINKS = /\b(stylesheet|icon|preload|modulepreload|preconnect|dns-prefetch|prefetch|manifest)\b/;

const decode = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(39|x27);/g, "'").replace(/&amp;/g, '&');

// Every start tag with its attributes. Comments, and script and style bodies, are matched whole so nothing in them is read as a tag.
const MARKUP = /<!--[\s\S]*?-->|<(script|style)\b((?:[^>"']|"[^"]*"|'[^']*')*)>[\s\S]*?<\/\1\s*>|<([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
export function tags(html) {
  const found = [...html.matchAll(MARKUP)].filter((m) => m[1] || m[3]).map((m) => ({ name: m[1] ?? m[3], rest: m[2] ?? m[4] }));
  return found.map(({ name, rest }) => ({
    name: name.toLowerCase(),
    attrs: Object.fromEntries([...rest.matchAll(/([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)].map((a) => [a[1].toLowerCase(), decode(a[2] ?? a[3] ?? a[4] ?? '')])),
  }));
}

// What the browser fetches to show the page, as opposed to what the reader may click.
export const loaded = (list) =>
  list.flatMap(({ name, attrs }) => [
    ...(attrs.src !== undefined ? [attrs.src] : []),
    ...(attrs.poster !== undefined ? [attrs.poster] : []),
    ...(attrs.srcset ?? '').split(',').map((part) => part.trim().split(/\s+/)[0]).filter(Boolean),
    ...(name === 'link' && LOADED_LINKS.test(attrs.rel ?? '') ? [attrs.href] : []),
  ]);

const styleAddresses = (css) => [...css.matchAll(/(?:url\(\s*|@import\s+)["']?([^"')\s;]+)/g)].map((m) => m[1]);

export const elsewhere = (address) => /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(address);
const external = (address) => /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(address);

const files = (folder) => (existsSync(folder) ? readdirSync(folder, { recursive: true }).map((f) => f.replaceAll('\\', '/')) : []);
const read = (rel) => readFileSync(join(DIST, rel), 'utf8');
const isFile = (rel) => existsSync(join(DIST, rel)) && statSync(join(DIST, rel)).isFile();
const all = files(DIST);
const pages = all.filter((f) => f.endsWith('.html'));
const reports = pages.filter((f) => f.startsWith('sample-proof/'));
const ours = pages.filter((f) => !reports.includes(f));
const written = ours.filter((f) => f !== '404.html');
const parsed = new Map(pages.map((page) => [page, tags(read(page))]));

// The built file an on-site address opens, or null.
const fileFor = (address) => {
  const path = decodeURI(address.split(/[?#]/)[0]);
  if (!path.startsWith(BASE)) return null;
  const rel = path.slice(BASE.length);
  return [rel, `${rel}.html`, posix.join(rel, 'index.html')].find(isFile) ?? null;
};
const addresses = (page) => parsed.get(page).flatMap(({ attrs }) => [attrs.href, attrs.src].filter((a) => a !== undefined));

test('the readers below see tags, what is loaded and what is another host', () => {
  const list = tags('<!-- <img src=x> --><script src="a.js">"<a href=no>"</script><link rel="stylesheet" href="//cdn/x.css"><link rel="canonical" href="https://h/"><img srcset="a.png 1x, https://h/b.png 2x"><a href="/y?a=1&amp;b=2">');
  assert.deepEqual(loaded(list), ['a.js', '//cdn/x.css', 'a.png', 'https://h/b.png']);
  assert.deepEqual(loaded(list).filter(elsewhere), ['//cdn/x.css', 'https://h/b.png']);
  assert.equal(list.at(-1).attrs.href, '/y?a=1&b=2');
  assert.ok(!elsewhere('data:image/png;base64,AA'));
});

test('the site was built', () => {
  assert.ok(isFile('index.html'), 'run pnpm build in website/ first');
});

test('the home page has the install commands and the three links', () => {
  const text = decode(read('index.html').split(/<[^>]*>/).join(''));
  for (const command of ['plugin marketplace add speedsharmaai/phaseproof', 'plugin install phaseproof@phaseproof', 'phaseproof install codex']) assert.ok(text.includes(command), command);
  const hrefs = addresses('index.html');
  for (const page of ['guide/start-a-project', 'guide/adopt-an-existing-project', 'guide/what-the-gate-cannot-stop']) assert.ok(hrefs.includes(`${BASE}${page}`), page);
});

test('every page built from Markdown has a canonical address, a description and a preview image', () => {
  for (const page of written) {
    const list = parsed.get(page);
    const canonical = list.find((t) => t.name === 'link' && t.attrs.rel === 'canonical')?.attrs.href;
    const image = list.find((t) => t.attrs.property === 'og:image')?.attrs.content;
    assert.ok(canonical?.startsWith(SITE), `${page}: canonical ${canonical}`);
    assert.ok(image?.startsWith(SITE) && isFile(image.slice(SITE.length)), `${page}: preview image ${image}`);
    assert.ok(list.find((t) => t.attrs.name === 'description')?.attrs.content, `${page}: description`);
    assert.ok(list.find((t) => t.attrs.property === 'og:title')?.attrs.content, `${page}: og:title`);
  }
});

test('no built page or stylesheet loads anything from another host', () => {
  for (const page of pages) {
    assert.deepEqual(loaded(parsed.get(page)).filter(elsewhere), [], page);
    assert.deepEqual(styleAddresses(parsed.get(page).map((t) => t.attrs.style ?? '').join('\n')).filter(elsewhere), [], `${page}, in a style`);
  }
  for (const sheet of all.filter((f) => f.endsWith('.css'))) {
    assert.deepEqual(styleAddresses(read(sheet)).filter(elsewhere), [], sheet);
  }
});

test('each sample report is linked from a page, with a target so the browser opens the file', () => {
  const anchors = written.flatMap((page) => parsed.get(page).filter((t) => t.name === 'a'));
  for (const name of ['chat', 'orders']) {
    assert.ok(anchors.some((a) => a.attrs.href === `${BASE}sample-proof/${name}/index.html` && a.attrs.target), name);
  }
});

test('every address that stays on the site starts with the base and matches a file', () => {
  for (const page of ours) {
    for (const address of addresses(page)) {
      if (external(address) || address.startsWith('#')) continue;
      assert.ok(address.startsWith(BASE) && fileFor(address), `${page}: ${address}`);
    }
  }
});

test('every link with a # points at an id on the page it opens', () => {
  const ids = (page) => new Set(parsed.get(page).map((t) => t.attrs.id).filter(Boolean));
  for (const page of pages) {
    for (const { attrs } of parsed.get(page)) {
      const address = attrs.href;
      if (!address?.includes('#') || external(address)) continue;
      const [path, anchor] = [address.slice(0, address.indexOf('#')), address.slice(address.indexOf('#') + 1)];
      if (!anchor) continue;
      const target = path ? fileFor(path) : page;
      assert.ok(target && parsed.has(target) && ids(target).has(decodeURIComponent(anchor)), `${page}: ${address}`);
    }
  }
});

test('the sample reports find every file they name beside them', () => {
  assert.deepEqual(reports.filter((f) => f.endsWith('index.html')).sort(), ['sample-proof/chat/index.html', 'sample-proof/orders/index.html']);
  for (const page of reports) {
    for (const address of addresses(page)) {
      if (external(address) || address.startsWith('#')) continue;
      const rel = posix.join(posix.dirname(page), decodeURI(address.split(/[?#]/)[0]));
      assert.ok(!address.startsWith('/') && isFile(rel), `${page}: ${address}`);
    }
  }
  assert.ok(all.some((f) => f.startsWith('sample-proof/chat/assets/') && f.endsWith('.webm')), 'the video of the chat report');
});

test('the search has its index, with the guides in it', () => {
  const index = all.filter((f) => /@localSearchIndex.*\.js$/.test(f)).map(read).join('');
  assert.ok(index.includes(`${BASE}guide/start-a-project`), 'the guide is in the index');
  assert.ok(!index.includes(`${BASE}changelog`), 'the changelog is left out');
});

test('the sitemap lists every guide and reference page, all on the site', () => {
  const listed = [...read('sitemap.xml').matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
  for (const address of listed) assert.ok(address.startsWith(SITE), address);
  for (const dir of ['guide', 'reference']) {
    for (const file of readdirSync(join(DOCS, dir)).filter((f) => f.endsWith('.md'))) assert.ok(listed.includes(`${SITE}${dir}/${file.slice(0, -3)}`), `${dir}/${file}`);
  }
});

test('llms.txt, the preview image and the page for a wrong address exist, and llms.txt names real pages', () => {
  for (const file of ['llms.txt', 'og.png', '404.html']) assert.ok(isFile(file), file);
  const named = [...read('llms.txt').matchAll(/\]\((https:[^)]*)\)/g)].map((m) => m[1]);
  assert.ok(named.length > 5);
  for (const address of named) assert.ok(address.startsWith(SITE) && fileFor(address.slice(SITE.length - BASE.length)), address);
});
