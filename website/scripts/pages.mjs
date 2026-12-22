// What the site config, the copy script and the plugin's tests share. Plain Node, no packages.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const BASE = '/phaseproof/';
export const SECTIONS = [
  { dir: 'guide', text: 'Guide' },
  { dir: 'reference', text: 'Reference' },
];

// The same rule as GitHub's heading anchors, which the links in docs/ are written for.
export const slugify = (heading) => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, '').replaceAll(' ', '-');

const unquote = (value) => {
  const text = value.trim();
  if (text.length < 2 || text.at(-1) !== text[0]) return text;
  if (text[0] === '"') return JSON.parse(text);
  return text[0] === "'" ? text.slice(1, -1).replaceAll("''", "'") : text;
};

export function readHeader(text) {
  const clean = text.replace(/\r\n?/g, '\n');
  const found = /^---\n([\s\S]*?)\n---\n/.exec(clean);
  const fields = (found?.[1] ?? '').split('\n').flatMap((line) => {
    const field = /^(\w+):(.*)$/.exec(line);
    return field ? [[field[1], unquote(field[2])]] : [];
  });
  return { fields: Object.fromEntries(fields), body: found ? clean.slice(found[0].length) : clean };
}

export function sectionPages(site, dir) {
  const folder = join(site, dir);
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((file) => file.endsWith('.md'))
    .map((file) => {
      const { title, order } = readHeader(readFileSync(join(folder, file), 'utf8')).fields;
      return { text: title, link: `/${dir}/${file.slice(0, -3)}`, order: Number(order) };
    })
    .sort((a, b) => a.order - b.order || a.link.localeCompare(b.link));
}

export const sidebar = (site) => SECTIONS.map(({ dir, text }) => ({ text, items: sectionPages(site, dir).map((page) => ({ text: page.text, link: page.link })) }));
