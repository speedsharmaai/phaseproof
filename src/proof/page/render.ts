// The page. Takes a model that is already redacted and returns HTML.
import { createHash } from 'node:crypto';
import type { Case, Model } from '../model';
import { caseSection } from './case';
import type { Source } from './evidence';
import { plural, short } from './format';
import { htmlOf, lines, markup, type Markup } from './markup';
import { badge } from './pieces';
import { rest } from './rest';
import { top } from './top';

export const LIMIT =
  'Secrets are found by where they stand and what they look like. One that nothing names, or that is named in an unusual way, can be missed, unless it is 8 characters or more and mixes letters and digits. Read the report before you send it.';

export type Page = {
  readonly css: string;
  readonly js: string;
  readonly src: Source;
  readonly reportId: string;
  readonly replaced: number;
};

const contents = (cases: readonly Case[]): readonly Markup[] =>
  lines(
    cases.map(
      (found, i) =>
        markup`<li><a href="#case-${i + 1}">${i + 1}. ${short(found.title, 300)}</a>${badge(found.status)}</li>`,
    ),
  );

const mainPart = (model: Model, { src, reportId, replaced }: Page): Markup => {
  const sections = model.cases.map((found, i) => caseSection(found, i, src));
  return markup`<body data-report="${reportId}" data-phase="${model.phase}">
<main>
${top(model)}
<h2>Test cases</h2>
<ol class="contents">
${contents(model.cases)}
</ol>
<div class="checkbar"><p id="checked">Tick each case you check by hand.</p><p id="saved" class="no-script" data-state="unsaved">Not saved: this page's script is off, so ticks and notes are lost when you close it.</p><button type="button" id="export" class="needs-script">Export my checks</button></div>
${lines(sections)}
${rest(model)}
<footer>
<p>${plural(replaced, 'replacement')} made to keep secrets out of this page. Hidden values show as &lt;redacted&gt;.</p>
<p>${LIMIT}</p>
<p>This cannot see inside a screenshot or a video: look at them before you pass the report on.</p>
<p>Report ${reportId}. Made by phaseproof. Nothing here is loaded from the internet.</p>
</footer>
</main>`;
};

const TITLES = { PASSED: 'Passed', INCOMPLETE: 'Not complete', FAILED: 'FAILED' } as const;

const titleOf = ({ verdict, sealed, phase }: Model): Markup =>
  markup`<title>${TITLES[verdict]}${sealed ? '' : ', NOT SEALED'}: phase ${phase} proof report</title>`;

const hash = (text: string): string =>
  `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

// The style and the script are the plugin's own files. They go in as they are, outside `markup`,
// because the policy allows them by the hash of these bytes.
export const render = (model: Model, page: Page): string => {
  const style = `\n${page.css}`;
  const script = `\n${page.js}`;
  const policy = `default-src 'none'; img-src 'self' data:; media-src 'self' data:; style-src ${hash(style)}; script-src ${hash(script)}; base-uri 'none'; form-action 'none'`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
${htmlOf(titleOf(model))}
<style>${style}</style>
</head>
${htmlOf(mainPart(model, page))}
<script>${script}</script>
</body>
</html>
`;
};
