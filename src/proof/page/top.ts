// The head of the page: the verdict and what a reader must know before the cases.
import type { Model } from '../model';
import { plainProblem, plural, short, when } from './format';
import { markup, type Markup } from './markup';

const VERDICTS = {
  PASSED: { kind: '', words: 'PASSED' },
  INCOMPLETE: { kind: ' incomplete', words: 'NOT COMPLETE' },
  FAILED: { kind: ' fail', words: 'FAILED' },
} as const;

const problemList = ({ verdict, problems }: Model): Markup | '' => {
  if (verdict === 'PASSED' || !problems.length) return '';
  const items = problems
    .slice(0, 30)
    .map((problem) => markup`<li>${short(plainProblem(problem))}</li>`);
  const more = problems.length > 30 ? markup`<li>and ${problems.length - 30} more</li>` : '';
  return markup`<ul>${items}${more}</ul>`;
};

const verdictBox = (model: Model, passed: number): Markup => {
  const { kind, words } = VERDICTS[model.verdict];
  const notRun = model.notRun ?? [];
  const skipped = notRun.length
    ? markup`<p>Did not run: ${short(notRun.join(', '))}. This is not a full test of the phase.</p>`
    : '';
  const total = plural(model.cases.length + notRun.length, 'test case');
  return markup`<div class="verdict${kind}" role="status"><strong>${words}</strong><p>${passed} of ${total} passed.</p>${skipped}${problemList(model)}</div>`;
};

const unsealed = ({ sealed, unsealed: reasons }: Model): Markup | '' =>
  sealed
    ? ''
    : markup`<div class="unsealed" role="alert"><strong>NOT SEALED</strong><p>This run could touch the real internet, so it does not count as proof. ${reasons.map((reason) => short(reason)).join(' ')}</p></div>`;

const facts = (model: Model, passed: number): Markup => {
  const notRun = model.notRun ?? [];
  const left = notRun.length ? `, ${notRun.length} not run` : '';
  const sealed = model.sealed
    ? 'Yes, checked at the start and the end'
    : markup`<strong>NO</strong>`;
  return markup`<dl class="facts">
<div><dt>Date</dt><dd>${when(model.date)}</dd></div>
<div><dt>Commit</dt><dd><code>${short(String(model.commit).slice(0, 12), 20)}</code></dd></div>
<div><dt>Test cases</dt><dd>${passed} passed, ${model.cases.length - passed} failed${left}</dd></div>
<div><dt>Sealed from the internet</dt><dd>${sealed}</dd></div>
</dl>`;
};

export const top = (model: Model): Markup => {
  const passed = model.cases.filter((found) => found.status === 'passed').length;
  const goal = model.goal ? markup`<p class="lead">${short(model.goal, 600)}</p>` : '';
  const notes = model.notes.map((note) => markup`<p class="note">${short(note)}</p>`);
  return markup`<p class="eyebrow">phaseproof report &middot; phase ${model.phase}</p>
<h1>${short(model.name, 120)}</h1>
${goal}
${verdictBox(model, passed)}
${unsealed(model)}
${notes}
${facts(model, passed)}`;
};
