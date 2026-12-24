import { lines, markup, type Markup } from './markup';

const STATUS: ReadonlyMap<unknown, readonly [string, string]> = new Map([
  ['passed', ['Passed', '']],
  ['failed', ['Failed', ' bad']],
  ['noisy', ['Cannot judge', ' warn']],
  ['unexpected', ['Not as planned', ' bad']],
]);

export const badge = (status: unknown): Markup => {
  const [words, kind] = STATUS.get(status) ?? ['Failed', ' bad'];
  return markup`<span class="badge${kind}">${words}</span>`;
};

const CHANGES: ReadonlyMap<unknown, string> = new Map([
  ['new', 'New'],
  ['gone', 'Gone'],
  ['noisy', 'Unstable'],
]);

export const changedBadge = (status: unknown): Markup =>
  status === 'same'
    ? markup`<span class="badge">Same</span>`
    : markup`<span class="badge warn">${CHANGES.get(status) ?? 'Changed'}</span>`;

export type Table = {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly unknown[])[];
  // Whether the columns stack on a narrow screen.
  readonly isStacking?: boolean;
};

// Nothing at all for a table without rows.
export const table = ({ headers, rows, isStacking = true }: Table): Markup | '' => {
  if (!rows.length) return '';
  const head = headers.map((header) => markup`<th scope="col">${header}</th>`);
  const body = rows.map((cells) => {
    const columns = cells.map((cell, i) => markup`<td data-label="${headers[i]}">${cell}</td>`);
    return markup`<tr>${columns}</tr>`;
  });
  const stacked = isStacking ? markup` class="stack"` : '';
  return markup`<div class="scroll"><table${stacked}><thead><tr>${head}</tr></thead><tbody>
${lines(body)}
</tbody></table></div>`;
};
