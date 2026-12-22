# Phase 13 tasks

How logixia does it, for reference while building: `website/` with VitePress, a `.vitepress/config.mts` that sets the base path, clean addresses, local search, the edit link, the sitemap and the tags for link previews; a theme folder that extends the default theme with a stylesheet of brand colours; `public/` for the icon, the preview image and `llms.txt`; one workflow that checks pull requests and one that deploys from `main` with the upload-pages-artifact and deploy-pages actions. The local copy is at `~/Documents/webcoderspeed/npm-packages/logixia/website` and its two workflows are `docs-check.yml` and `docs.yml`. Read them. Do not copy logixia's wording, colours or components, and note two differences: logixia uses npm and a package to read page headers, and this site uses pnpm and reads them with its own few lines.

## 1 · The site package

- [x] The planner's first commit: this plan replaces the older one in `phases/phase-13-website-docs/`, and rule 2 in `phases/README.md` ends with the new wording about release pins
- [x] `website/package.json`: private, the same pinned pnpm as the root, scripts for `dev`, `build`, `preview` and `sync`. VitePress and the three font packages are the only dependencies
- [x] `website/pnpm-lock.yaml` committed
- [x] `website/.vitepress/config.mts`: base `/phaseproof/`, clean addresses, title, description, local search, nav with Guide, Reference and Changelog, `README.md` left out of the pages. `markdown.anchor.slugify` follows GitHub's rules for heading addresses (`tests/markdown.mjs` has them), because the docs' links are written and tested for GitHub, and VitePress's own rule differs, for one, on a heading that starts with a number
- [x] `website/README.md`: the commands, and the rule that pages are edited in `docs/`, never in `website/`
- [x] `.gitignore`: the site's `node_modules`, build output, cache, and everything the copy script writes

**Check:** In `website/`: `pnpm install --frozen-lockfile --ignore-scripts && pnpm build` exits 0 and writes `index.html` under `.vitepress/dist/`.

## 2 · The copy script

- [ ] `website/scripts/sync-docs.mjs`, plain Node, no imports outside Node itself and this folder. Paths are joined with Node's path functions so it runs on Windows
- [ ] Copy `docs/guide/` and `docs/reference/` into the site. Read `title`, `description` and `order` from the top of each page with a small reader of its own; stop with the file name when any of the three is missing or the description is over 160 characters
- [ ] Copy the changelog in as one page, giving it a title and description, since the file itself has none
- [ ] Links, by the four rules in the scope: to another copied page, a site address; to a file that exists elsewhere in the repo, its GitHub address; to a picture or to `docs/sample-proof/`, the copy served by the site; to anything that does not exist, stop and name the page and the link. A link to a folder in the repo becomes its GitHub address too. External addresses and same-page `#anchors` pass through unchanged
- [ ] A link to the sample report is written with `target="_self"`, so the browser opens the real file instead of the site's own router looking for a page of that name
- [ ] Copy the pictures the pages use into `website/public/`, and `docs/sample-proof/` whole
- [ ] Pictures marked for GitHub's light or dark mode: keep both, and mark each so the site's stylesheet shows the one for its theme
- [ ] For each copied page, read the last commit date of its source file and write it into the copy's header; a page with no history yet gets today's date
- [ ] `website/scripts/pages.mjs`: the function that turns the copied pages into the sidebar. Plain `.mjs`, imported by the site config and by the test
- [ ] Each page under `docs/guide/` and `docs/reference/` gets its three header lines
- [ ] `docs/guide/read-a-proof-report.md` links to `../sample-proof/chat/index.html` and `../sample-proof/orders/index.html`, to open on the site. GitHub shows those as source, so the links to the two zip files stay beside them

**Check:** `node --test tests/website-sync.test.mjs` passes on a small fixture tree, on Linux, macOS and Windows: page counts match; a page with no `description` stops the copy and names the file; a link from one guide to another becomes a site address without `.md`; a link to `../../README.md` becomes a GitHub address; a link to `./no-such-page.md` stops the copy and names it; a light and dark picture pair comes out as two marked pictures; each copy carries the date of its source's last commit (the fixture is a small git repository with one commit at a fixed past date, and the test expects that date); and the sidebar lists pages in `order`.

## 3 · Colours, type, light and dark

- [x] `website/.vitepress/theme/index.ts` extending the default theme without its bundled font, and `custom.css` setting the theme's colour and font variables from this table, for light and for dark. The values are the ones in the project's Pencil document, which phase 14's design uses too

  | Name | Light | Dark |
  |---|---|---|
  | paper (page) | `#F4EFE6` | `#161513` |
  | card | `#FBF8F2` | `#1F1D1A` |
  | ink (text) | `#1D1B18` | `#EFE9DE` |
  | muted (second text) | `#6A6358` | `#A39B8E` |
  | line | `#DDD4C5` | `#34312C` |
  | accent (green) | `#1F5A44` | `#86C9A8` |
  | accent, soft | `#E3ECE6` | `#1D2C25` |
  | warn (red-brown) | `#A4462A` | `#E89A7E` |
  | warn, soft | `#F3E2DA` | `#2E211C` |
  | text on accent | `#F4EFE6` | `#161513` |

- [x] Fraunces for headings, Inter for text, JetBrains Mono for code, from packages that ship the font files. Two weights of each at most
- [x] The rule that shows a marked picture only in its own theme
- [x] `website/public/icon.svg`: the logo mark, the letter p in Fraunces on a rounded accent square. The letter is drawn as a path, so the file needs no font. The planner puts it there (`_launch/phase14-images/icon.svg`) before the build starts

**Check:** The built home page and one guide page, opened in the browser setup of task 6 in light and in dark, show the phaseproof colours and fonts, and one picture per pair; the screenshots go into `progress.md`.

## 4 · Home page, previews, and the page for a wrong address

- [x] `website/index.md`: the name, the one-sentence description, the install commands for Claude Code and for the Codex CLI, and three links: start a project, adopt an existing one, what the gate cannot stop. No custom components
- [x] In the config: a canonical address, title and description on every page, the tags link previews read, a sitemap that uses the dates from the copy script, and edit links that point at the real files (`docs/...` for guides and reference, `website/index.md` for the home page, `CHANGELOG.md` for the changelog)
- [x] `website/public/og.png`: the README's header picture, fitted whole on a paper-coloured 1200 by 630 canvas
- [x] `website/public/llms.txt`: what phaseproof is in three sentences, the install commands, and the main pages with one line each
- [x] A 404 page with links home and to the guides

**Check:** `node --test website/tests/built.test.mjs` passes after a build: the home page's text holds `plugin marketplace add speedsharmaai/phaseproof`, `plugin install phaseproof@phaseproof` and `phaseproof install codex`, with no rule about the block they are in or what stands before them, since phase 14 sets them differently; it has the three links; every page built from Markdown (not the sample report or the 404 page) has a canonical address, a description and a preview image tag; no built page loads anything from another host, which means every `src`, `srcset`, stylesheet, icon, font and preload address is on the site (ordinary links may go anywhere), and `raw.githubusercontent.com` appears in none of them; at least one page links to each sample report, with an address that starts with `/phaseproof/sample-proof/` and with its target; on every page except the two sample reports, every `href` and `src` that stays on the site, other than a same-page `#` link, starts with `/phaseproof/` and matches a file in the build; every link with a `#`, same-page ones included, points at an id on the page it opens; in the sample reports, every relative address matches a file beside them; canonical addresses, preview image addresses and sitemap entries all start with `https://speedsharmaai.github.io/phaseproof/`; the sitemap lists every guide and reference page; `llms.txt`, `og.png` and the 404 page exist; and both sample reports' `index.html` files and the chat one's video are in the build.

## 5 · Check and publish

- [ ] `.github/workflows/docs-check.yml`: on pull requests that touch `docs/`, `website/`, `.github/assets/`, the changelog, `scripts/lib/hosts.mjs` (phase 14 reads it) or the workflow itself. On Node 24, turn on the pinned pnpm with `corepack enable`, install with the lockfile and scripts off, build (the build runs the copy script first), run `website/tests/built.test.mjs`
- [ ] `.github/workflows/docs.yml`: on pushes to `main` that touch the same paths, and by hand. Build, upload the Pages artifact, deploy. Full git history is fetched, since the copy script reads dates from it
- [ ] Both: GitHub-owned actions only, since `pnpm/action-setup` is not on the repository's allowlist; every action pinned to a commit; `permissions: {}` at the top; `contents: read` to build; `pages: write` and `id-token: write` only on the deploy job; `persist-credentials: false` on checkout; the `github-pages` environment and one deploy at a time on the publish workflow
- [ ] `ci.yml` is not changed, and the plugin's own test run does not build the site
- [ ] `docs-check` is not made a required check: it only runs when those paths change, and a required check that never runs would hold up every other pull request. The planner looks at it before merging
- [ ] Dependabot watches `website/`, with a `chore` prefix and the scope included, so its titles pass `pr-title.yml`. If the subject it writes still fails there, the planner retitles those pull requests by hand, as for the ones open today
- [ ] The planner turns Pages on for the repository with the source set to GitHub Actions, before the first deploy

**Check:** A pull request that adds `[x](./no-such-page.md)` to a guide gets a failing `docs-check`, and the failure names the page. That pull request is a throwaway and is closed without merging. After this phase merges, the deploy run is green, the time from merge to green is under 10 minutes and is written in `progress.md`, and `curl -s -o /dev/null -w "%{http_code}"` prints 200 for the home page, one guide page, one reference page, `/phaseproof/sitemap.xml`, `/phaseproof/llms.txt` and `/phaseproof/sample-proof/chat/index.html`.

## 6 · Search, tried for real

- [x] The browser setup: the Playwright image phase 10 pins, started with plain `docker run` with its network on, and the pinned Playwright package installed in a scratch folder outside the repo. Not through `phaseproof sim`, whose browser has no way out to the internet
- [ ] On `pnpm preview` before the pull request, and again on the live site after the merge: open the search box, type "kickoff", and confirm the "start a project" guide is in the results. Screenshot into `progress.md`
- [x] Click through to the sample report from a page of the site, not by typing its address, and confirm its video plays
- [ ] The live screenshots and the merge-to-live time exist only after the merge, so one small follow-up pull request that touches only `progress.md` is allowed

**Check:** `progress.md` has both screenshots.

## 7 · Warm the mocks before the first scenario

- [x] In `scripts/lib/sim/session.mjs`, `runOnce`: after `simUp` has returned and before the scenario loop, each mock is asked for an ordinary path (`/`, where a 404 is a fine answer) until one answer comes back in under 200 ms, at most 20 times. It is asked from inside its own container with the `curl` the code already uses there. The time is the one curl reports (`-w '%{time_total}'`), not the time the docker command took. Each try has a limit of 5 seconds (`--max-time 5`). Not `/__admin/health`: the health check has asked that many times by then, and the mock is still slow for everything else
- [x] It stays ahead of the line that clears each mock's journal, so a warm-up is never listed as a call the app made
- [x] Skipped in an online run, where a mock passes requests on to the real vendor
- [x] A mock that is still slow after the last try gets one printed line, and the run goes on
- [x] `docs/guide/simulate-a-system.md`: the paragraph that tells readers about this failure now says that mocks are warmed first and what the printed line means

**Check:** A new test on the suite's fake docker shows every mock asked before the first scenario, the journal cleared after that, an online run asking none, and a mock that stays slow giving the line and not a failure. The new test supplies its own answers for the warm-up calls, and the shared fake is not edited. Then for real: `sim compare` on a prepared copy of `examples/orders`, three times, each from `sim down`, with `broker-restart` (the first to run) passing in every before run and no mock reported as still slow. The time of the first ordinary request with and without the fix goes into `progress.md`, because three green runs on a quiet laptop prove little alone.

## 8 · The plugin does not use the site, and the release

- [x] Nothing under `scripts/`, `hooks/`, `skills/` or `agents/` reads or names the folder
- [x] README: a link to the site on the first screen. The "what it runs and sends" page under `docs/`: one line saying the plugin does not use the website folder. PRIVACY.md: the two sentences from the scope
- [x] `docs/decisions/0009-the-website-lives-in-the-repo.md` marked Accepted
- [x] The changelog says the site exists and that mocks are warmed
- [ ] Version 1.0.1 in `.claude-plugin/plugin.json` and `package.json`, CHANGELOG entry, pull request, merge, tag `v1.0.1`, GitHub release

**Check:** `npm test` passes without the site's packages installed, and no existing test is edited except for the release pins in rule 2 of `phases/README.md`; `grep -rn "website/" scripts hooks skills agents` prints nothing; and a fresh install of `phaseproof@phaseproof` in an empty Claude Code config folder reports 1.0.1 and `doctor` passes.

## Traps in this phase

- The base path. On GitHub Pages the site lives under `/phaseproof/`, so every asset and link has to respect it. The dev server uses the same base, so a link that works locally without it will break when published.
- VitePress fails a build on a dead link, which is wanted. The copy script must not make that check useless by turning unknown links into GitHub links: only files that exist get one.
- The copies are not in git, so VitePress's own "last updated" finds nothing for them. Dates come from the copy script.
- Pages has to be set to "GitHub Actions" before the first deploy run, or the deploy job fails with a message that does not say why.
- The header lines added to the docs show up on GitHub as a small table at the top of each page. Keep them to three lines.
- The default theme brings its own copy of Inter. Extend the version of the theme without fonts, or the page ships the font twice.
- The plugin's CI runs on Node 20 and on Windows. The copy script and its test must not need anything the site's packages provide.
- A picture fetched from GitHub's raw file host would work and would break the privacy sentence this phase adds. The built-page test looks for that host by name.
- Windows checks files out with CRLF line endings. The header reader normalises them first.
- VitePress reads Markdown as Vue. A bare `<name>` or a double brace outside backticks can break the build, so the pages keep both inside code.
- Inside a Vue component VitePress neither adds the base path to a plain `href` nor checks it for dead links. The test on built links is what catches those, here and in phase 14.
