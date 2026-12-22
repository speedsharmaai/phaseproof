import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type HeadConfig } from 'vitepress';
import { BASE, SECTIONS, readHeader, sectionPages, sidebar, slugify } from '../scripts/pages.mjs';

const SITE = `https://speedsharmaai.github.io${BASE}`;
const REPO = 'https://github.com/speedsharmaai/phaseproof';
const DESCRIPTION = 'phaseproof keeps your coding agent from writing code until you approve the plan, and has the work checked by a reviewer.';
const site = fileURLToPath(new URL('..', import.meta.url));

const pageUrl = (relativePath: string): string => SITE + relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '');

// VitePress dates a page from git, and the copies are not in git.
const copiedDate = (url: string): string | undefined => {
  try {
    return readHeader(readFileSync(join(site, `${url || 'index'}.md`), 'utf8')).fields.lastUpdated;
  } catch {
    return undefined;
  }
};

export default defineConfig({
  lang: 'en-US',
  title: 'phaseproof',
  description: DESCRIPTION,
  base: BASE,
  cleanUrls: true,
  lastUpdated: true,
  srcExclude: ['README.md', 'tests/**'],
  sitemap: {
    hostname: SITE,
    transformItems: (items) => items.map((item) => ({ ...item, lastmod: copiedDate(item.url) ?? item.lastmod })),
  },
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${BASE}icon.svg` }],
  ],
  markdown: {
    anchor: { slugify },
    headers: { slugify },
    toc: { slugify },
    // VitePress leaves inline code to Vue, which would read the double braces the docs write in it.
    config: (md) => {
      const inline = md.renderer.rules.code_inline!;
      md.renderer.rules.code_inline = (tokens, index, options, env, self) => {
        tokens[index]!.attrSet('v-pre', '');
        return inline(tokens, index, options, env, self);
      };
    },
  },
  themeConfig: {
    logo: { src: '/icon.svg', alt: '' },
    nav: [
      ...SECTIONS.map(({ dir, text }) => ({ text, link: sectionPages(site, dir)[0]?.link ?? '/', activeMatch: `/${dir}/` })),
      { text: 'Changelog', link: '/changelog' },
    ],
    sidebar: sidebar(site),
    outline: { level: [2, 3] },
    search: { provider: 'local' },
    // Given as a drawing: for an icon known by name, the theme can fall back to fetching it from another host.
    socialLinks: [{ icon: { svg: readFileSync(join(site, '.vitepress/github.svg'), 'utf8') }, link: REPO, ariaLabel: 'phaseproof on GitHub' }],
    editLink: {
      // Sent to the browser as text, so it cannot use anything from outside itself.
      pattern: ({ filePath }) => {
        const source = filePath === 'changelog.md' ? 'CHANGELOG.md' : filePath === 'index.md' ? 'website/index.md' : `docs/${filePath}`;
        return `https://github.com/speedsharmaai/phaseproof/edit/main/${source}`;
      },
      text: 'Edit this page on GitHub',
    },
    lastUpdated: { text: 'Last changed', formatOptions: { dateStyle: 'medium' } },
    footer: { message: 'Released under the MIT License.' },
  },
  transformHead({ pageData, title, description }) {
    if (pageData.isNotFound) return [];
    const url = pageUrl(pageData.relativePath);
    const image = `${SITE}og.png`;
    const head: HeadConfig[] = [
      ['link', { rel: 'canonical', href: url }],
      ['meta', { property: 'og:site_name', content: 'phaseproof' }],
      ['meta', { property: 'og:type', content: 'website' }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:image', content: image }],
      ['meta', { property: 'og:image:width', content: '1200' }],
      ['meta', { property: 'og:image:height', content: '630' }],
      ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ];
    return head;
  },
});
