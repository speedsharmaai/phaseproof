import type { Case, Row } from '../model';
import { evidence, type Source } from './evidence';
import { duration, short } from './format';
import { lines, markup, type Markup } from './markup';
import { badge, changedBadge, table } from './pieces';
import { stepItem } from './step';

const shown = (value: unknown): string =>
  short(typeof value === 'string' ? value : JSON.stringify(value), 300);

const beforeAndAfter = (rows: readonly Row[]): Markup | '' => {
  if (!rows.length) return '';
  const cells = rows.map((row) => [
    short(row.name, 120),
    shown(row.before),
    shown(row.after),
    changedBadge(row.status),
  ]);
  const made = table({ headers: ['Value', 'Before', 'After', 'Result'], rows: cells });
  return markup`<h4>Before and after</h4>${made}`;
};

const heading = (found: Case, number: number): Markup => {
  const why = found.why ? markup`<p class="why">${short(found.why, 600)}</p>` : '';
  const reason = found.reason ? markup`<p class="reason">${short(found.reason)}</p>` : '';
  const failure = found.beforeFailure
    ? markup`<p class="note">${short(found.beforeFailure)}</p>`
    : '';
  const notes = found.notes.map((note) => markup`<p class="note">${short(note)}</p>`);
  return markup`<header><div><p class="num">Case ${number} &middot; ${duration(found.ms)}</p><h3>${short(found.title, 300)}</h3></div>${badge(found.status)}</header>
${why}${reason}
${failure}${notes}`;
};

export const caseSection = (found: Case, index: number, source: Source): Markup => {
  const number = index + 1;
  const manual = found.manual.map((line) => markup`<li>${short(line)}</li>`);
  return markup`<section class="case" id="case-${number}" data-case="case-${number}" data-title="${short(found.title, 200)}">
${heading(found, number)}
<h4>Steps</h4>
<ol class="steps">
${lines(found.steps.map(stepItem))}
</ol>
${evidence(found, source)}
${beforeAndAfter(found.compare.rows)}
<div class="yourself"><h4>Check it yourself</h4>
<ol>${manual}</ol>
<label><input type="checkbox">I checked this and it behaved as described</label>
<textarea aria-label="Your notes for this case" placeholder="Notes: what you saw"></textarea></div>
</section>`;
};
