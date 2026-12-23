// Checks on the sixteen docs pages and on what draws them. Run after `pnpm build`; the plugin's own test run never does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sources } from '../scripts/sync-docs.mjs';
import { readHeader } from '../scripts/pages.mjs';
import { breakAfterSlashes } from '../.vitepress/code-breaks.ts';
import { labelTables } from '../.vitepress/table-labels.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DIST = join(ROOT, 'website/.vitepress/dist');
const STYLES = join(ROOT, 'website/.vitepress/theme/docs');
const read = (rel) => readFileSync(join(DIST, rel), 'utf8');
const PAGES = sources(ROOT).map(({ from, to }) => ({ from, page: to.replace(/\.md$/, '.html') }));
const article = (html) => /<main class="main"[^>]*>([\s\S]*?)<\/main>/.exec(html)[1];

// Each start tag's name and its quoted attributes, which is how the build writes every one that matters here.
const tags = (html) =>
  [...html.matchAll(/<([a-z][\w-]*)((?:[^>"]|"[^"]*")*)>/g)].map(([, name, rest]) => ({ name, attrs: Object.fromEntries([...rest.matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])) }));
const elsewhere = (address) => /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(address);
const decode = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(39|x27);/g, "'").replace(/&amp;/g, '&');
const words = (text) => text.match(/[\p{L}\p{N}]+/gu) ?? [];
// A tag that starts or ends a block parts two words; any other, such as a colour inside code, does not.
const BLOCKS = /<\/?(?:address|blockquote|br|div|h\d|li|ol|p|pre|table|tbody|td|th|thead|tr|ul)\b[^>]*>/;
const LABELS = /<(?:button|span class="lang")[^>]*>[\s\S]*?<\/(?:button|span)>/;
const textOf = (html) => decode(html.split(/<[^>]*>/).join(''));
const shown = (html) => words(textOf(html.split(LABELS).join('').split(BLOCKS).join(' ')));
// The words of a Markdown page: without its header, its link addresses, the alt text of pictures, the
// names of code languages and the numbers of ordered lists, which the browser draws itself.
const written = (markdown) => {
  const fences = [];
  const lines = readHeader(markdown).body.split('\n').map((line) => {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fences.length) {
      if (!mark?.startsWith(fences[0])) return line;
      fences.pop();
      return '';
    }
    if (mark) {
      fences.push(mark);
      return '';
    }
    return line
      .replace(/^(\s*)\d+\.\s/, '$1')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\]\([^)]*\)/g, ']');
  });
  return words(lines.join('\n'));
};

test('the sixteen docs pages are built', () => {
  assert.equal(PAGES.length, 16);
});

test('every body cell has its column name, and every table its roles', () => {
  const counts = [];
  for (const { page } of PAGES) {
    for (const [table] of article(read(page)).matchAll(/<table\b[\s\S]*?<\/table>/g)) {
      const list = tags(table);
      const head = [...table.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1]).trim());
      assert.equal(list[0].attrs.role, 'table', page);
      assert.equal(list[0].attrs.tabindex, '0', page);
      for (const [name, role] of [['thead', 'rowgroup'], ['tbody', 'rowgroup'], ['tr', 'row'], ['th', 'columnheader'], ['td', 'cell']]) {
        for (const { attrs } of list.filter((t) => t.name === name)) assert.equal(attrs.role, role, `${page}: ${name}`);
      }
      list.filter((t) => t.name === 'td').forEach(({ attrs }, index) => assert.equal(decode(attrs['data-label']), head[index % head.length], `${page}: cell ${index}`));
      counts.push(list.filter((t) => t.name === 'td').length);
    }
  }
  const cells = counts.reduce((sum, count) => sum + count, 0);
  assert.ok(cells > 200, `${cells} cells`);
});

test('the closing line is once on each docs page, and on no other', () => {
  const closing = (html) => tags(html).filter((t) => t.attrs.class?.split(' ').includes('pp-docs-foot')).length;
  for (const { page } of PAGES) {
    const html = read(page);
    assert.equal(closing(html), 1, page);
    assert.match(html, /MIT licence\. A guardrail against drift, not a sandbox\./, page);
  }
  for (const page of ['index.html', '404.html']) assert.equal(closing(read(page)), 0, page);
});

test('the words of each built page are those of its source', () => {
  for (const { from, page } of PAGES) {
    assert.deepEqual(shown(article(read(page))), written(readFileSync(join(ROOT, from), 'utf8')), from);
  }
});

// Class names in selectors only: rules' bodies, strings and attribute tests hold dots that are not classes.
const classes = (css) => {
  const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"]*"|'[^']*'/g, '').replace(/\[[^\]]*\]/g, '').replace(/\{[^{}]*\}/g, '{}');
  return new Set([...selectors.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]));
};

// A plain word such as `title` is all over the script, so it counts only where a class is set. A name with
// a hyphen counts anywhere: VitePress builds some of those lists away from the element.
const CLASS_SET = /\bclass="([^"]*)"|\bclass:(?:\w+\()?(\[[^\]]*\]|"[^"]*"|'[^']*'|`[^`]*`)/g;

test('every class the docs stylesheet names is in the built pages or the built script', () => {
  const named = classes(readdirSync(STYLES).map((f) => readFileSync(join(STYLES, f), 'utf8')).join('\n'));
  const built = readdirSync(DIST, { recursive: true }).filter((f) => /\.(html|js)$/.test(f) && !f.startsWith('sample-proof')).map(read).join('\n');
  const set = new Set([...built.matchAll(CLASS_SET)].flatMap((m) => (m[1] ?? m[2]).match(/[\w-]+/g) ?? []));
  assert.ok(named.size > 30, `${named.size} classes`);
  const missing = [...named].filter((name) => !set.has(name) && !(name.includes('-') && new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(built)));
  assert.deepEqual(missing, []);
});

test('the search box shows headings only, and names its keys in words', () => {
  const settings = read('index.html').replaceAll('\\"', '"');
  assert.match(settings, /"disableDetailedView":true/);
  for (const words of ['"navigateText":"to move"', '"selectText":"to open"', '"closeText":"to close"']) assert.ok(settings.includes(words), words);
});

test('a chosen search result and a heading link show where the keyboard is', () => {
  assert.match(readFileSync(join(STYLES, 'search.css'), 'utf8'), /\.result:focus-visible \{\s*outline: 2px solid/);
  assert.match(readFileSync(join(STYLES, 'page.css'), 'utf8'), /\.vp-doc h2 \.header-anchor \{\s*top: 0;/);
});

test('on a phone the rows of a table stack, and a value carries its column name', () => {
  const [, phone] = readFileSync(join(STYLES, 'table.css'), 'utf8').split('@media (max-width: 639px)');
  assert.match(phone, /:is\(table, tbody, tr, td\) \{\s*display: block;/);
  assert.match(phone, /content: attr\(data-label\);/);
});

test('nothing on a docs page or in its stylesheet is loaded from another host', () => {
  for (const { page } of PAGES) {
    const loaded = tags(read(page)).flatMap(({ name, attrs }) => [attrs.src, ...(name === 'link' && /stylesheet|preload|icon|preconnect/.test(attrs.rel) ? [attrs.href] : [])]);
    assert.deepEqual(loaded.filter((address) => address && elsewhere(address)), [], page);
  }
  for (const file of readdirSync(STYLES)) {
    const addresses = [...readFileSync(join(STYLES, file), 'utf8').matchAll(/(?:url\(\s*|@import\s+)["']?([^"')\s;]+)/g)].map((m) => m[1]);
    for (const address of addresses) assert.ok(address.startsWith('data:'), `${file}: ${address}`);
  }
});

const token = (type, children = null, content = '') => ({ type, children, content, attrs: {}, attrSet(name, value) { this.attrs[name] = value; } });
const text = (content) => token('text', null, content);
const inline = (...children) => token('inline', children);
const row = (cell, ...values) => [token('tr_open'), ...values.flatMap((value) => [token(cell), value, token(cell.replace('open', 'close'))]), token('tr_close')];
const table = (head, ...rows) => [
  token('table_open'), token('thead_open'), ...row('th_open', ...head), token('thead_close'),
  token('tbody_open'), ...rows.flatMap((values) => row('td_open', ...values)), token('tbody_close'), token('table_close'),
];

test('labelTables names each cell after its column, code and all, and starts again at the next table', () => {
  const first = table([inline(text('Tool')), inline(text('What '), token('code_inline', null, 'install'), text(' writes'))], [inline(text('a')), inline(text('b'))], [inline(), inline(text('d'))]);
  const second = table([inline(token('strong_open'), text('Key'), token('strong_close'))], [inline(text('k'))]);
  const tokens = [...first, ...second];
  labelTables(tokens);
  const cells = tokens.filter((t) => t.type === 'td_open');
  assert.deepEqual(cells.map((t) => t.attrs['data-label']), ['Tool', 'What install writes', 'Tool', 'What install writes', 'Key']);
  assert.deepEqual(tokens.filter((t) => t.attrs.role).slice(0, 4).map((t) => t.attrs.role), ['table', 'rowgroup', 'row', 'columnheader']);
  assert.equal(cells[0].attrs.role, 'cell');
});

test('labelTables leaves a page without tables alone', () => {
  const tokens = [token('paragraph_open'), inline(text('words')), token('paragraph_close')];
  labelTables(tokens);
  assert.ok(tokens.every((t) => Object.keys(t.attrs).length === 0));
  labelTables([]);
});

test('a path may break after a slash; a command and an address stay whole', () => {
  const pieces = (value) => {
    const line = { type: 'element', children: [{ type: 'element', tagName: 'span', children: [{ type: 'text', value }] }] };
    breakAfterSlashes(line);
    return line.children[0].children.map((n) => n.value ?? `<${n.tagName}>`).join('');
  };
  assert.equal(pieces('phases/phase-01/tasks.md'), 'phases/<wbr>phase-01/<wbr>tasks.md');
  assert.equal(pieces('run /phaseproof:approve 01'), 'run /phaseproof:approve 01');
  assert.equal(pieces('https://github.com/x ~/a 1/3'), 'https://github.com/<wbr>x ~/<wbr>a 1/3');
  assert.equal(pieces(''), '');
  assert.match(read('reference/files.html'), /\/<wbr>/);
});

// A <wbr> breaks even where `white-space: pre` keeps every other line whole.
test('on a wide screen the path breaks are switched off, so code keeps its own lines', () => {
  assert.match(readFileSync(join(STYLES, 'code.css'), 'utf8'), /@media \(min-width: 640px\) \{[^}]*\bwbr \{\s*display: none;/);
});

// The words above the fold wrap differently in a stand-in font, and the page under them jumps.
test('a docs page asks for the fonts of its first screen before it draws', () => {
  for (const { page } of PAGES) {
    const fonts = tags(read(page)).filter((t) => t.name === 'link' && t.attrs.rel === 'preload' && t.attrs.as === 'font');
    const names = fonts.map((t) => t.attrs.href.replace(/^\/phaseproof\/assets\/(.*)-normal\..*$/, '$1')).sort();
    assert.deepEqual(names, ['fraunces-latin-600', 'inter-latin-400', 'inter-latin-600', 'jetbrains-mono-latin-400'], page);
    for (const { attrs } of fonts) assert.ok(existsSync(join(DIST, attrs.href.slice('/phaseproof/'.length))), attrs.href);
  }
});
