// The page. Takes an already redacted model and returns HTML: every value is escaped here, and long ones are cut here.
import { createHash } from 'node:crypto';

export const LIMIT = 'Secrets are found by where they stand and what they look like. One that nothing names, or that is named in an unusual way, can be missed, unless it is 8 characters or more and mixes letters and digits. Read the report before you send it.';
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);
const clip = (value, max) => {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, max)} ... (cut, ${text.length} characters in all)` : text;
};
const t = (value, max = 600) => esc(clip(value, max));
const json = (value, max = 4000) => esc(clip(typeof value === 'string' ? value : JSON.stringify(value, null, 2) ?? '', max));
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const duration = (ms) => (!Number.isFinite(ms) ? '' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
const when = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? clip(iso, 40) : `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
};

const plain = (problem) => String(problem).replace('**Changes behaviour:** in the scope does not list it', 'the plan for this phase does not say it should').replaceAll('**', '');

const STATUS = { passed: ['Passed', ''], failed: ['Failed', ' bad'], noisy: ['Cannot judge', ' warn'], unexpected: ['Not as planned', ' bad'] };
const badge = (status) => `<span class="badge${(STATUS[status] ?? STATUS.failed)[1]}">${(STATUS[status] ?? STATUS.failed)[0]}</span>`;
const changedBadge = (status) => (status === 'same' ? '<span class="badge">Same</span>' : `<span class="badge warn">${esc(status === 'new' ? 'New' : status === 'gone' ? 'Gone' : status === 'noisy' ? 'Unstable' : 'Changed')}</span>`);

function table(headers, rows, stack = true) {
  if (!rows.length) return '';
  const head = headers.map((h) => `<th scope="col">${esc(h)}</th>`).join('');
  const body = rows.map((cells) => `<tr>${cells.map((c, i) => `<td data-label="${esc(headers[i])}">${c}</td>`).join('')}</tr>`).join('\n');
  return `<div class="scroll"><table${stack ? ' class="stack"' : ''}><thead><tr>${head}</tr></thead><tbody>\n${body}\n</tbody></table></div>`;
}

function step(s) {
  const details = s.asked || s.saw !== undefined && s.saw !== null;
  const raw = [s.asked ? `<p>What was asked</p><pre>${json(s.asked)}</pre>` : '', s.saw === undefined || s.saw === null ? '' : `<p>What came back</p><pre>${json(s.saw)}</pre>`].join('');
  return `<li${s.state === 'ok' ? '' : ` class="${s.state === 'failed' ? 'failed' : 'notrun'}"`}><p>${t(s.says)}${s.cleanup ? ' (tidying up)' : ''}${s.state === 'failed' ? ' <span class="badge bad">Failed</span>' : ''}</p>
<dl class="pair"><dt>Expected</dt><dd>${t(s.expected)}</dd><dt>Happened</dt><dd>${t(s.happened)}</dd></dl>${details ? `<details><summary>Details</summary>${raw}</details>` : ''}</li>`;
}

function evidence(c, src) {
  const img = (i, alt, caption) => (i === null ? `<figure><figcaption>${caption}</figcaption><p>No picture: it is missing, or no longer matches what the run recorded.</p></figure>` : src(i) === null ? `<figure><figcaption>${caption}</figcaption><p>This file no longer matches what the run recorded, so it is not shown.</p></figure>` : `<figure><figcaption>${caption}</figcaption><img src="${esc(src(i))}" alt="${alt}" loading="lazy"></figure>`);
  const sides = [];
  const single = [];
  for (const s of c.shots) {
    const label = t(s.name, 80);
    if (s.status === 'changed') sides.push(`<div class="sides"><h5>${label}: changed</h5>${img(s.before, `${label}, before`, 'Before')}${img(s.after, `${label}, after`, 'After')}${s.diff === null ? '' : img(s.diff, `${label}, where it differs`, 'Where they differ')}</div>`);
    else if (s.status === 'noisy') sides.push(`<div class="sides"><h5>${label}: unstable between two runs of the old code</h5>${img(s.after, `${label}, after`, 'After')}</div>`);
    else if (s.status === 'gone') single.push(img(s.before, `${label}, before`, `${label}: only the old code showed this`));
    else single.push(img(s.after, label, `${label}: ${s.status === 'same' ? 'same as before' : 'new'}`));
  }
  const videos = c.videos.map((v, n) => (v.asset === null ? `<p>${t(v.note ?? 'A video is missing.')}</p>` : src(v.asset) === null ? '<p>A video no longer matches what the run recorded, so it is not shown.</p>' : `<figure><figcaption>Video of this case${c.videos.length > 1 ? ` (${n + 1} of ${c.videos.length})` : ''}</figcaption><video controls preload="metadata" src="${esc(src(v.asset))}"></video></figure><p class="printed">(A video of this case is in the report on screen.)</p>`));
  const traces = c.traces.map((p) => `<p>A browser trace for developers is kept at <code>${t(p)}</code>. It is not part of this report.</p>`);
  if (!c.shots.length && !videos.length && !traces.length) return '';
  return `<h4>What it looked like</h4>${videos.join('')}${sides.join('')}${single.length ? `<div class="shots">${single.join('')}</div>` : ''}${traces.join('')}`;
}

function caseBlock(c, i, src) {
  const rows = c.compare.rows.map((r) => [t(r.name, 120), t(typeof r.before === 'string' ? r.before : JSON.stringify(r.before), 300), t(typeof r.after === 'string' ? r.after : JSON.stringify(r.after), 300), changedBadge(r.status)]);
  return `<section class="case" id="case-${i + 1}" data-case="case-${i + 1}" data-title="${t(c.title, 200)}">
<header><div><p class="num">Case ${i + 1} &middot; ${esc(duration(c.ms))}</p><h3>${t(c.title, 300)}</h3></div>${badge(c.status)}</header>
${c.why ? `<p class="why">${t(c.why, 600)}</p>` : ''}${c.reason ? `<p class="reason">${t(c.reason)}</p>` : ''}
${c.beforeFailure ? `<p class="note">${t(c.beforeFailure)}</p>` : ''}${c.notes.map((n) => `<p class="note">${t(n)}</p>`).join('')}
<h4>Steps</h4>
<ol class="steps">
${c.steps.map(step).join('\n')}
</ol>
${evidence(c, src)}
${rows.length ? `<h4>Before and after</h4>${table(['Value', 'Before', 'After', 'Result'], rows)}` : ''}
<div class="yourself"><h4>Check it yourself</h4>
<ol>${c.manual.map((m) => `<li>${t(m)}</li>`).join('')}</ol>
<label><input type="checkbox">I checked this and it behaved as described</label>
<textarea aria-label="Your notes for this case" placeholder="Notes: what you saw"></textarea></div>
</section>`;
}

function top(model) {
  const failed = model.verdict !== 'PASSED';
  const incomplete = model.verdict === 'INCOMPLETE';
  const notRun = model.notRun ?? [];
  const passed = model.cases.filter((c) => c.status === 'passed').length;
  const problems = failed && model.problems.length ? `<ul>${model.problems.slice(0, 30).map((p) => `<li>${t(plain(p))}</li>`).join('')}${model.problems.length > 30 ? `<li>and ${model.problems.length - 30} more</li>` : ''}</ul>` : '';
  return `<p class="eyebrow">phaseproof report &middot; phase ${esc(model.phase)}</p>
<h1>${t(model.name, 120)}</h1>
${model.goal ? `<p class="lead">${t(model.goal, 600)}</p>` : ''}
<div class="verdict${incomplete ? ' incomplete' : failed ? ' fail' : ''}" role="status"><strong>${incomplete ? 'NOT COMPLETE' : failed ? 'FAILED' : 'PASSED'}</strong><p>${passed} of ${plural(model.cases.length + notRun.length, 'test case')} passed.</p>${notRun.length ? `<p>Did not run: ${t(notRun.join(', '))}. This is not a full test of the phase.</p>` : ''}${problems}</div>
${model.sealed ? '' : `<div class="unsealed" role="alert"><strong>NOT SEALED</strong><p>This run could touch the real internet, so it does not count as proof. ${model.unsealed.map((u) => t(u)).join(' ')}</p></div>`}
${model.notes.map((n) => `<p class="note">${t(n)}</p>`).join('')}
<dl class="facts">
<div><dt>Date</dt><dd>${esc(when(model.date))}</dd></div>
<div><dt>Commit</dt><dd><code>${t(String(model.commit).slice(0, 12), 20)}</code></dd></div>
<div><dt>Test cases</dt><dd>${passed} passed, ${model.cases.length - passed} failed${notRun.length ? `, ${notRun.length} not run` : ''}</dd></div>
<div><dt>Sealed from the internet</dt><dd>${model.sealed ? 'Yes, checked at the start and the end' : '<strong>NO</strong>'}</dd></div>
</dl>`;
}

function rest(model) {
  const failures = table(['Case', 'What was broken on purpose', 'What should happen', 'What happened'], model.failures.map((f) => [t(f.title, 200), t(f.broken), t(f.expected), t(f.happened)]));
  const checks = table(['Command', 'Result', 'Time'], model.checks.results.map((r) => [`<code>${t(r.cmd, 300)}</code>${r.tail ? `<details><summary>Output</summary><pre>${esc(clip(r.tail, 4000))}</pre></details>` : ''}`, r.ok ? '<span class="badge">Pass</span>' : '<span class="badge bad">Fail</span>', esc(duration(r.ms))]));
  const env = model.environment;
  const images = table(['Service', 'Image', 'Id', 'Where it came from'], env.images.map((i) => [t(i.service, 80), t(i.image, 160), `<code class="id">${t(String(i.id).slice(0, 19), 20)}</code>`, `${t(i.how)}${i.before ? `. Before: ${t(i.before.how)}${i.before.ref ? ` (${t(i.before.ref, 160)})` : ''} <code class="id">${t(String(i.before.id).slice(0, 19), 20)}</code>` : ''}`]));
  return `${failures ? `<h2>Failures tested</h2>${failures}` : ''}
<h2>Automated checks</h2>
${model.checks.note ? `<p class="note">${t(model.checks.note)}</p>` : ''}${checks || (model.checks.note ? '' : '<p>No check run is recorded.</p>')}
<h2>Environment</h2>
<h4>Faked for this run (no real outside service was called)</h4>
${env.mocks.length ? `<ul>${env.mocks.map((m) => `<li>${t(m.api, 80)}, played by ${t(m.service, 80)}</li>`).join('')}</ul>` : '<p>Nothing was mocked.</p>'}
${env.browser ? `<h4>Browser</h4><p>${t(env.browser.how)}${env.browser.image ? `: ${t(env.browser.image, 200)} <code>${t(String(env.browser.id).slice(0, 19), 20)}</code>` : ''}</p>` : ''}
<h4>Images</h4>${images || '<p>No images are recorded.</p>'}
${env.stack.length ? `<h4>What the project talks to</h4>${table(['Kind', 'Name', 'Folder'], env.stack.map((e) => [t(e.kind, 60), t(e.name, 120), t(e.folder, 200)]), false)}` : ''}`;
}

const hash = (text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

// src(n) gives the address of evidence file n, or null when it could not be used.
export function render(model, { css, js, src, reportId, replaced }) {
  const style = `\n${css}`;
  const script = `\n${js}`;
  const csp = `default-src 'none'; img-src 'self' data:; media-src 'self' data:; style-src ${hash(style)}; script-src ${hash(script)}; base-uri 'none'; form-action 'none'`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${model.verdict === 'PASSED' ? 'Passed' : model.verdict === 'INCOMPLETE' ? 'Not complete' : 'FAILED'}${model.sealed ? '' : ', NOT SEALED'}: phase ${esc(model.phase)} proof report</title>
<style>${style}</style>
</head>
<body data-report="${esc(reportId)}" data-phase="${esc(model.phase)}">
<main>
${top(model)}
<h2>Test cases</h2>
<ol class="contents">
${model.cases.map((c, i) => `<li><a href="#case-${i + 1}">${i + 1}. ${t(c.title, 300)}</a>${badge(c.status)}</li>`).join('\n')}
</ol>
<div class="checkbar"><p id="checked">Tick each case you check by hand.</p><p id="saved" class="no-script" data-state="unsaved">Not saved: this page's script is off, so ticks and notes are lost when you close it.</p><button type="button" id="export" class="needs-script">Export my checks</button></div>
${model.cases.map((c, i) => caseBlock(c, i, src)).join('\n')}
${rest(model)}
<footer>
<p>${plural(replaced, 'replacement')} made to keep secrets out of this page. Hidden values show as &lt;redacted&gt;.</p>
<p>${LIMIT}</p>
<p>This cannot see inside a screenshot or a video: look at them before you pass the report on.</p>
<p>Report ${esc(reportId)}. Made by phaseproof. Nothing here is loaded from the internet.</p>
</footer>
</main>
<script>${script}</script>
</body>
</html>
`;
}
