import type { Step } from '../model';
import { asJson, short } from './format';
import { markup, type Markup } from './markup';

const detailsOf = ({ asked, saw }: Step): Markup | '' => {
  const hasSaw = saw !== undefined && saw !== null;
  if (!asked && !hasSaw) return '';
  const request = asked ? markup`<p>What was asked</p><pre>${asJson(asked)}</pre>` : '';
  const answer = hasSaw ? markup`<p>What came back</p><pre>${asJson(saw)}</pre>` : '';
  return markup`<details><summary>Details</summary>${request}${answer}</details>`;
};

export const stepItem = (step: Step): Markup => {
  const { state, cleanup } = step;
  const kind = state === 'ok' ? '' : markup` class="${state === 'failed' ? 'failed' : 'notrun'}"`;
  const tidying = cleanup ? ' (tidying up)' : '';
  const failed = state === 'failed' ? markup` <span class="badge bad">Failed</span>` : '';
  return markup`<li${kind}><p>${short(step.says)}${tidying}${failed}</p>
<dl class="pair"><dt>Expected</dt><dd>${short(step.expected)}</dd><dt>Happened</dt><dd>${short(step.happened)}</dd></dl>${detailsOf(step)}</li>`;
};
