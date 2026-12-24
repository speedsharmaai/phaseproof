// What follows the cases: the failures made on purpose, the checks and the environment.
import type { Environment, ImageRow, Model } from '../model';
import { clip, duration, short } from './format';
import { markup, type Markup } from './markup';
import { table } from './pieces';

const failuresTable = ({ failures }: Model): Markup | '' =>
  table({
    headers: ['Case', 'What was broken on purpose', 'What should happen', 'What happened'],
    rows: failures.map((found) => [
      short(found.title, 200),
      short(found.broken),
      short(found.expected),
      short(found.happened),
    ]),
  });

const checksBlock = ({ checks: { note, results } }: Model): Markup => {
  const rows = results.map((result) => {
    const output = result.tail
      ? markup`<details><summary>Output</summary><pre>${clip(result.tail, 4000)}</pre></details>`
      : '';
    return [
      markup`<code>${short(result.cmd, 300)}</code>${output}`,
      result.ok
        ? markup`<span class="badge">Pass</span>`
        : markup`<span class="badge bad">Fail</span>`,
      duration(result.ms),
    ];
  });
  const made = table({ headers: ['Command', 'Result', 'Time'], rows });
  const said = note ? markup`<p class="note">${short(note)}</p>` : '';
  const none = note ? '' : markup`<p>No check run is recorded.</p>`;
  return markup`${said}${made || none}`;
};

const shortId = (id: unknown): string => short(String(id).slice(0, 19), 20);

const imageRow = ({ service, image, id, how, before }: ImageRow): readonly unknown[] => {
  const earlier = before
    ? markup`. Before: ${short(before.how)}${before.ref ? ` (${short(before.ref, 160)})` : ''} <code class="id">${shortId(before.id)}</code>`
    : '';
  return [
    short(service, 80),
    short(image, 160),
    markup`<code class="id">${shortId(id)}</code>`,
    markup`${short(how)}${earlier}`,
  ];
};

const mocked = ({ mocks }: Environment): Markup => {
  if (!mocks.length) return markup`<p>Nothing was mocked.</p>`;
  const items = mocks.map(
    (mock) => markup`<li>${short(mock.api, 80)}, played by ${short(mock.service, 80)}</li>`,
  );
  return markup`<ul>${items}</ul>`;
};

const browserBlock = ({ browser }: Environment): Markup | '' => {
  if (!browser) return '';
  const image = browser.image
    ? markup`: ${short(browser.image, 200)} <code>${shortId(browser.id)}</code>`
    : '';
  return markup`<h4>Browser</h4><p>${short(browser.how)}${image}</p>`;
};

const talksTo = ({ stack }: Environment): Markup | '' => {
  if (!stack.length) return '';
  const rows = stack.map((entry) => [
    short(entry.kind, 60),
    short(entry.name, 120),
    short(entry.folder, 200),
  ]);
  const made = table({ headers: ['Kind', 'Name', 'Folder'], rows, isStacking: false });
  return markup`<h4>What the project talks to</h4>${made}`;
};

export const rest = (model: Model): Markup => {
  const env = model.environment;
  const failures = failuresTable(model);
  const tested = failures ? markup`<h2>Failures tested</h2>${failures}` : '';
  const images = table({
    headers: ['Service', 'Image', 'Id', 'Where it came from'],
    rows: env.images.map(imageRow),
  });
  return markup`${tested}
<h2>Automated checks</h2>
${checksBlock(model)}
<h2>Environment</h2>
<h4>Faked for this run (no real outside service was called)</h4>
${mocked(env)}
${browserBlock(env)}
<h4>Images</h4>${images || markup`<p>No images are recorded.</p>`}
${talksTo(env)}`;
};
