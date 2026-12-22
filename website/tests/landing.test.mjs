// Checks on the home page and on what draws it. Run after `pnpm build`; the plugin's own test run never does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { hostGroups, writeHosts } from '../scripts/hosts-data.mjs';
import { hostsTable } from '../../scripts/lib/hosts.mjs';
import { CLAUDE_COMMANDS, CODEX_COMMANDS, breakPieces, displayParts, shellText } from '../.vitepress/theme/commands.ts';
import { copyWords, createCopier } from '../.vitepress/theme/copier.ts';
import { createControls } from '../.vitepress/theme/flow/controls.ts';
import { createPlayer } from '../.vitepress/theme/flow/player.ts';
import { BOXES, LINES, REST_MS, TRAVEL_MS, frames, zones } from '../.vitepress/theme/flow/story.ts';

const BASE = '/phaseproof/';
const LEVELS = ['tested live', 'built from the docs', 'advisory'];
const file = (rel) => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const home = () => readFileSync(file('.vitepress/dist/index.html'), 'utf8');

const decode = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(39|x27);/g, "'").replace(/&amp;/g, '&');
const words = (markup) => decode(markup.split(/<[^>]*>/).join('')).replace(/\s+/g, ' ').trim();
// The innermost elements of one name, so a list inside a list is found too.
const inside = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b([^>]*)>((?:(?!<${name}\\b)[\\s\\S])*?)</${name}>`, 'g'))].map((m) => ({ attrs: m[1], text: words(m[2]), html: m[2] }));
const attribute = (attrs, name) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs)?.[1];
const starts = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b([^>]*)>`, 'g'))].map((m) => m[1]);

test('the built home page has the heading of every section, in the order drawn', () => {
  const headings = [...home().matchAll(/<h([12])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => words(m[2]));
  assert.deepEqual(headings, [
    'Make the AI build in phases.',
    'You sign the plan. Others check the work.',
    'Any model. Any tool. Proof you can watch.',
    'Open the proof and watch it run.',
    'Which tools, and how sure we are.',
    'What it will not do.',
    'Start your first phase.',
  ]);
  assert.ok(inside(home(), 'footer').some((f) => f.text.startsWith('MIT licence. A guardrail against drift, not a sandbox.')), 'the footer');
  assert.equal(inside(home(), 'main').length, 1);
});

test('the terminal is text in the page, with the refusal and the approval', () => {
  const [terminal] = inside(home(), 'figure');
  for (const line of ['phaseproof: phase 01 is not approved, so code stays closed.', 'VERDICT: PASS', '/phaseproof:approve 01', 'Wrote 48 lines']) {
    assert.ok(terminal.text.indexOf(line) >= 0, line);
  }
});

test('every picture has words for it, a size, loads late, and comes in both themes', () => {
  const pictures = starts(home(), 'img').filter((attrs) => attribute(attrs, 'src')?.startsWith(`${BASE}landing/`));
  assert.equal(pictures.length, 6);
  for (const attrs of pictures) {
    assert.ok(attribute(attrs, 'alt')?.length > 40, attrs);
    assert.ok(Number(attribute(attrs, 'width')) && Number(attribute(attrs, 'height')), attrs);
    assert.equal(attribute(attrs, 'loading'), 'lazy');
  }
  const names = pictures.map((attrs) => attribute(attrs, 'src').slice(`${BASE}landing/`.length));
  for (const name of names.filter((n) => n.endsWith('-light.png'))) assert.ok(names.includes(name.replace('-light', '-dark')), name);
  // A decorative picture has an empty one, which is written as a bare `alt`.
  for (const attrs of starts(home(), 'img')) assert.match(attrs, /\salt(?=[\s=]|$)/, attrs);
});

test('the flow is drawn in the page with its words as text, one description, and a named pause button', () => {
  const drawing = inside(home(), 'svg').find((svg) => attribute(svg.attrs, 'role') === 'img');
  assert.match(attribute(drawing.attrs, 'aria-label'), /^A phase in three lanes/);
  const said = inside(drawing.html, 'text').map((t) => t.text);
  for (const word of ['You', 'Builder', 'Checks', 'Code locked', 'Code open, for this phase only', 'PASS', 'FAIL: fix it']) assert.ok(said.includes(word), word);
  for (const { name, note } of Object.values(BOXES)) assert.ok(said.includes(name) && said.includes(note), name);
  const [play] = inside(home(), 'button').filter((b) => attribute(b.attrs, 'aria-label')?.endsWith('the animation'));
  assert.ok(play, 'the button');
});

test('the built styles stop the easing for someone who asks for less motion', () => {
  const folder = file('.vitepress/dist/assets/');
  const css = readdirSync(folder).filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(folder, f), 'utf8')).join('');
  assert.match(css, /@media ?\(prefers-reduced-motion: ?reduce\)\{[^@]*\.box[^{}]*rect[^{}]*\{transition:none\}/);
});

test('one round visits the boxes in order, takes 12 to 14 seconds and rests on the full drawing', () => {
  const list = frames();
  const stays = list.filter((f) => f.box && !f.line).map((f) => f.box);
  assert.deepEqual(stays, ['plan', 'plan-review', 'approve', 'build', 'proof', 'review', 'build', 'proof', 'review', 'gate', 'live']);
  assert.deepEqual(list.filter((f) => f.line).map((f) => f.line), ['to-plan-review', 'to-approve', 'to-build', 'to-proof', 'to-review', 'fail', 'to-proof', 'to-review', 'pass', 'to-live']);
  for (const f of list.filter((f) => f.line)) assert.ok(LINES[f.line] && f.ms === TRAVEL_MS, f.line);
  assert.deepEqual(list.at(-1), { box: null, line: null, ms: REST_MS, opened: false });
  const round = list.slice(0, -1).reduce((sum, f) => sum + f.ms, 0);
  assert.ok(round >= 12000 && round <= 14000, `${round} ms`);
  const stay = (box) => list.find((f) => f.box === box && !f.line).ms;
  assert.ok(stay('approve') > stay('build') && stay('live') > stay('build'));
});

test('the zones change places at the approval and are untouched at rest', () => {
  const list = frames();
  const approval = list.findIndex((f) => f.box === 'approve' && !f.line);
  assert.deepEqual(zones(list[approval - 1]), { locked: 'strong', open: '', unlocked: false });
  for (const f of list.slice(approval, -1)) assert.deepEqual(zones(f), { locked: 'quiet', open: 'strong', unlocked: true });
  for (const rest of [null, list.at(-1)]) assert.deepEqual(zones(rest), { locked: '', open: '', unlocked: true });
});

test('the player goes round, keeps the time left when halted, and runs one clock however often it is started', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const shown = [];
  const player = createPlayer([100, 50], (index) => shown.push(index));
  player.start();
  player.start();
  t.mock.timers.tick(100);
  t.mock.timers.tick(30);
  player.halt();
  player.halt();
  t.mock.timers.tick(1000);
  assert.deepEqual(shown, [0, 1]);
  player.start();
  t.mock.timers.tick(19);
  assert.deepEqual(shown, [0, 1, 1]);
  t.mock.timers.tick(1);
  assert.deepEqual(shown, [0, 1, 1, 0]);
  player.halt();
});

test('nothing on the home page is loaded from outside the site', () => {
  const html = home();
  const loaded = [...html.matchAll(/\s(?:src|srcset|poster)="([^"]*)"/g)].map((m) => m[1]);
  for (const attrs of starts(html, 'link')) {
    if (/\b(stylesheet|icon|preload|modulepreload|preconnect|dns-prefetch|prefetch|manifest)\b/.test(attribute(attrs, 'rel') ?? '')) loaded.push(attribute(attrs, 'href'));
  }
  assert.ok(loaded.length > 8);
  for (const address of loaded) assert.ok(address.startsWith(BASE) || address.startsWith('data:'), address);
});

test('the tools row and the chips name what hostsTable() gives each level, and nothing not supported yet', () => {
  const rows = hostsTable();
  const named = (level) => rows.filter((r) => r.level === level).map((r) => r.name);
  const lists = inside(home(), 'ul').filter((list) => attribute(list.attrs, 'data-level'));
  assert.deepEqual(lists.map((list) => attribute(list.attrs, 'data-level')), LEVELS);
  for (const list of lists) assert.deepEqual(inside(list.html, 'li').map((li) => li.text), named(attribute(list.attrs, 'data-level')));
  const chips = inside(home(), 'ul').find((list) => attribute(list.attrs, 'aria-label') === 'Tools the write gate installs into');
  assert.deepEqual(inside(chips.html, 'li').map((li) => li.text), [...named('tested live'), ...named('built from the docs')]);
  for (const name of named('not supported yet')) assert.ok(words(home()).indexOf(name) < 0, name);
});

test('the sample report link opens the file, and each command box has a named button', () => {
  const sample = inside(home(), 'a').find((a) => a.text === 'Open the sample report');
  assert.equal(attribute(sample.attrs, 'href'), `${BASE}sample-proof/chat/index.html`);
  assert.equal(attribute(sample.attrs, 'target'), '_self');
  const buttons = inside(home(), 'button').filter((b) => b.text === 'Copy');
  assert.deepEqual(buttons.map((b) => attribute(b.attrs, 'aria-label')), ['Copy the Claude Code install commands', 'Copy the Claude Code install commands', 'Copy the Codex install commands']);
});

test('the preview image is 1200 by 630 and under 300 KB', () => {
  const png = readFileSync(file('public/og.png'));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.ok(png.length < 300 * 1024, `${png.length} bytes`);
});

test('hostGroups keeps the order of the table, leaves out what is not supported and refuses a level it does not know', () => {
  const rows = [
    { name: 'A', level: 'advisory' },
    { name: 'B', level: 'tested live' },
    { name: 'C', level: 'not supported yet' },
    { name: 'D', level: 'tested live' },
  ];
  assert.deepEqual(hostGroups(rows), { 'tested live': ['B', 'D'], 'built from the docs': [], advisory: ['A'] });
  assert.throws(() => hostGroups([{ name: 'E', level: 'beta' }]), /E: the home page has no group for the level "beta"/);
});

test('writeHosts writes the groups of the real table as JSON', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'pp-hosts-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeHosts(join(folder, 'hosts.json'));
  assert.deepEqual(JSON.parse(readFileSync(join(folder, 'hosts.json'), 'utf8')), hostGroups(hostsTable()));
});

test('the phone leaves out the written line break of the clone command only, and may break its address', () => {
  assert.deepEqual(displayParts(CODEX_COMMANDS[0]), ['git clone https://github.com/speedsharmaai/phaseproof', '~/phaseproof']);
  assert.deepEqual(displayParts(CODEX_COMMANDS[3]), [CODEX_COMMANDS[3]]);
  assert.deepEqual(breakPieces('git clone https://github.com/speedsharmaai/phaseproof'), ['git clone https://github.com/', 'speedsharmaai/phaseproof']);
  assert.deepEqual(breakPieces('mkdir -p ~/.local/bin'), ['mkdir -p ~/.local/bin']);
});

test('the copied commands are the ones drawn', () => {
  assert.equal(shellText(CLAUDE_COMMANDS), 'claude plugin marketplace add speedsharmaai/phaseproof &&\nclaude plugin install phaseproof@phaseproof');
  assert.equal(shellText(['a', 'b']), 'a\nb');
});

test('pasted into a shell, the Codex block runs every step in order', { skip: process.platform === 'win32' }, (t) => {
  const home_ = mkdtempSync(join(tmpdir(), 'pp-codex-'));
  t.after(() => rmSync(home_, { recursive: true, force: true }));
  const bin = join(home_, 'stubs');
  mkdirSync(bin);
  mkdirSync(join(home_, 'your-project'));
  for (const name of ['git', 'phaseproof']) {
    writeFileSync(join(bin, name), `#!/bin/sh\necho "${name} $* in \${PWD##*/}" >> "$HOME/log"\n`);
    chmodSync(join(bin, name), 0o755);
  }
  execFileSync('bash', ['-e'], { cwd: home_, env: { HOME: home_, PATH: `${bin}:/usr/bin:/bin` }, input: `${shellText(CODEX_COMMANDS)}\n` });
  const ran = readFileSync(join(home_, 'log'), 'utf8').trim().split('\n').map((line) => line.replace(home_, '~').replace(/ in [^ ]+$/, (at) => (at === ' in your-project' ? at : '')));
  assert.deepEqual(ran, [
    'git clone https://github.com/speedsharmaai/phaseproof ~/phaseproof',
    'phaseproof init --check npm test in your-project',
    'phaseproof install codex in your-project',
    'phaseproof allow claude in your-project',
  ]);
});

// A copier and every state it has shown.
const copier = (write) => {
  const shown = [];
  return { shown, ...createCopier(write, (state) => shown.push(state), 100) };
};

test('a copy says so and then rests again, and a second press starts the wait over', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const written = [];
  const { shown, copy } = copier(async (text) => void written.push(text));
  await copy('one');
  t.mock.timers.tick(60);
  await copy('two');
  t.mock.timers.tick(60);
  assert.deepEqual(shown, ['copied', 'copied']);
  t.mock.timers.tick(40);
  assert.deepEqual(shown, ['copied', 'copied', 'idle']);
  assert.deepEqual(written, ['one', 'two']);
});

test('two presses before the first write ends leave one wait running', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { shown, copy } = copier(async () => {});
  await Promise.all([copy('a'), copy('a')]);
  t.mock.timers.tick(100);
  assert.deepEqual(shown, ['copied', 'copied', 'idle']);
});

test('a refused clipboard is said and stays said, and stop drops the wait', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const answers = [false, true];
  const { shown, copy, stop } = copier(async () => {
    if (!answers.shift()) throw new Error('not allowed');
  });
  await copy('x');
  t.mock.timers.tick(500);
  assert.deepEqual(shown, ['failed']);
  await copy('x');
  stop();
  t.mock.timers.tick(500);
  assert.deepEqual(shown, ['failed', 'copied']);
});

// The page, the motion setting and the observer the flow watches, with a player that only remembers.
function flow({ reduced = false } = {}) {
  const calls = [];
  const world = { still: Object.assign(new EventTarget(), { matches: reduced }), page: Object.assign(new EventTarget(), { hidden: false }) };
  const seen = {};
  world.Observer = class {
    constructor(report) {
      seen.report = (...intersecting) => report(intersecting.map((isIntersecting) => ({ isIntersecting })));
    }
    observe() {}
    disconnect() {
      seen.disconnected = true;
    }
  };
  const player = { running: false, start: () => (player.running = true), halt: () => (player.running = false) };
  const controls = createControls(player, (now) => calls.push(now));
  const stop = controls.watch(world, {});
  const hide = (hidden) => {
    world.page.hidden = hidden;
    world.page.dispatchEvent(new Event('visibilitychange'));
  };
  return { world, seen, player, controls, stop, hide, last: () => calls.at(-1), calls };
}

test('the flow plays only on screen, by the newest report of a batch', () => {
  const { player, seen } = flow();
  assert.equal(player.running, false);
  seen.report(false, true);
  assert.equal(player.running, true);
  seen.report(true, false);
  assert.equal(player.running, false);
});

test('with reduced motion the flow does not start by itself, and Play starts it', () => {
  const { player, seen, controls, last } = flow({ reduced: true });
  seen.report(true);
  assert.equal(player.running, false);
  assert.deepEqual(last(), { wanted: false, running: false });
  controls.toggle();
  assert.equal(player.running, true);
});

test('a hidden tab stops the flow, and leaving the page takes everything down', () => {
  const { world, player, seen, stop, hide, calls } = flow();
  seen.report(true);
  hide(true);
  assert.equal(player.running, false);
  hide(false);
  assert.equal(player.running, true);
  stop();
  assert.equal(player.running, false);
  assert.equal(seen.disconnected, true);
  const before = calls.length;
  world.still.dispatchEvent(new Event('change'));
  hide(true);
  assert.equal(calls.length, before);
});

test('the copy button says what happened, and what to do when it could not', () => {
  assert.deepEqual(copyWords('idle', 'it'), { button: 'Copy', name: 'Copy it', status: '' });
  assert.deepEqual(copyWords('copied', 'it'), { button: 'Copied', name: 'Copied: it', status: 'Copied to the clipboard.' });
  assert.equal(copyWords('failed', 'it').status, 'Copying did not work. Select the text and copy it by hand.');
  assert.equal(copyWords('failed', 'it').button, 'Copy');
});
