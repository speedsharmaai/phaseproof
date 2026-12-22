# Phase 13 tasks

How logixia does it, for reference while building: `website/` with VitePress, a `.vitepress/config.mts` that sets the base path, clean addresses, local search, the edit link, the sitemap and the tags for link previews; a theme folder that extends the default theme with a stylesheet of brand colours; `public/` for the icon, the preview image and `llms.txt`; one workflow that checks pull requests and one that deploys from `main` with the upload-pages-artifact and deploy-pages actions. The local copy is at `~/Documents/webcoderspeed/npm-packages/logixia/website` and its two workflows are `docs-check.yml` and `docs.yml`. Read them. Do not copy logixia's wording, colours or components, and note two differences: logixia uses npm and a package to read page headers, and this site uses pnpm and reads them with its own few lines.

## 1 · The site package

- [ ] `website/package.json`: private, the same pinned pnpm as the root, scripts for `dev`, `build`, `preview` and `sync`. VitePress and the three font packages are the only dependencies
- [ ] `website/pnpm-lock.yaml` committed
- [ ] `website/.vitepress/config.mts`: base `/phaseproof/`, clean addresses, title, description, local search, nav with Guide, Reference and Changelog, `README.md` left out of the pages
- [ ] `website/README.md`: the commands, and the rule that pages are edited in `docs/`, never in `website/`
- [ ] `.gitignore`: the site's `node_modules`, build output, cache, and everything the copy script writes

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

**Check:** `node --test tests/website-sync.test.mjs` passes on a small fixture tree, on Linux, macOS and Windows: page counts match; a page with no `description` stops the copy and names the file; a link from one guide to another becomes a site address without `.md`; a link to `../../README.md` becomes a GitHub address; a link to `./no-such-page.md` stops the copy and names it; a light and dark picture pair comes out as two marked pictures; each copy carries a date; and the sidebar lists pages in `order`.

## 3 · Colours, type, light and dark

- [ ] `website/.vitepress/theme/index.ts` extending the default theme without its bundled font, and `custom.css` setting the theme's colour and font variables from phaseproof's values, for light and for dark
- [ ] Fraunces for headings, Inter for text, JetBrains Mono for code, from packages that ship the font files. Two weights of each at most
- [ ] The rule that shows a marked picture only in its own theme
- [ ] `website/public/`: the icon and the logo mark, as SVG

**Check:** The built home page and one guide page, opened in the browser setup of task 6 in light and in dark, show the phaseproof colours and fonts, and one picture per pair; the screenshots go into `progress.md`.

## 4 · Home page, previews, and the page for a wrong address

- [ ] `website/index.md`: the name, the one-sentence description, the install commands for Claude Code and for the Codex CLI, and three links: start a project, adopt an existing one, what the gate cannot stop. No custom components
- [ ] In the config: a canonical address, title and description on every page, the tags link previews read, a sitemap that uses the dates from the copy script, and edit links that point at the real files (`docs/...` for guides and reference, `website/index.md` for the home page, `CHANGELOG.md` for the changelog)
- [ ] `website/public/og.png`: the README's header picture, fitted whole on a paper-coloured 1200 by 630 canvas
- [ ] `website/public/llms.txt`: what phaseproof is in three sentences, the install commands, and the main pages with one line each
- [ ] A 404 page with links home and to the guides

**Check:** `node --test website/tests/built.test.mjs` passes after a build: the home page has the two install blocks and the three links; every page built from Markdown (not the sample report or the 404 page) has a canonical address, a description and a preview image tag; no built page loads anything from another host, which means every `src`, `srcset`, stylesheet, icon, font and preload address is on the site (ordinary links may go anywhere), and `raw.githubusercontent.com` appears in none of them; the link to the sample report carries its target; the sitemap lists every guide and reference page; `llms.txt`, `og.png` and the 404 page exist; and both sample reports' `index.html` files and the chat one's video are in the build.

## 5 · Check and publish

- [ ] `.github/workflows/docs-check.yml`: on pull requests that touch `docs/`, `website/`, `.github/assets/`, the changelog, `scripts/lib/hosts.mjs` (phase 14 reads it) or the workflow itself. On Node 24, turn on the pinned pnpm with `corepack enable`, install with the lockfile and scripts off, build (the build runs the copy script first), run `website/tests/built.test.mjs`
- [ ] `.github/workflows/docs.yml`: on pushes to `main` that touch the same paths, and by hand. Build, upload the Pages artifact, deploy. Full git history is fetched, since the copy script reads dates from it
- [ ] Both: GitHub-owned actions only, since `pnpm/action-setup` is not on the repository's allowlist; every action pinned to a commit; `permissions: {}` at the top; `contents: read` to build; `pages: write` and `id-token: write` only on the deploy job; `persist-credentials: false` on checkout; the `github-pages` environment and one deploy at a time on the publish workflow
- [ ] `ci.yml` is not changed, and the plugin's own test run does not build the site
- [ ] `docs-check` is not made a required check: it only runs when those paths change, and a required check that never runs would hold up every other pull request. The planner looks at it before merging
- [ ] Dependabot watches `website/`
- [ ] The planner turns Pages on for the repository with the source set to GitHub Actions, before the first deploy

**Check:** A pull request that adds `[x](./no-such-page.md)` to a guide gets a failing `docs-check`, and the failure names the page. After this phase merges, the deploy run is green, the time from merge to green is under 10 minutes and is written in `progress.md`, and `curl -s -o /dev/null -w "%{http_code}"` prints 200 for the home page, one guide page, one reference page, `/phaseproof/sitemap.xml`, `/phaseproof/llms.txt` and `/phaseproof/sample-proof/chat/index.html`.

## 6 · Search, tried for real

- [ ] The browser setup: the Playwright image phase 10 pins, started with plain `docker run` with its network on, and the pinned Playwright package installed in a scratch folder outside the repo. Not through `phaseproof sim`, whose browser has no way out to the internet
- [ ] On `pnpm preview` before the pull request, and again on the live site after the merge: open the search box, type "kickoff", and confirm the "start a project" guide is in the results. Screenshot into `progress.md`
- [ ] Click through to the sample report from a page of the site, not by typing its address, and confirm its video plays
- [ ] The live screenshots and the merge-to-live time exist only after the merge, so one small follow-up pull request that touches only `progress.md` is allowed

**Check:** `progress.md` has both screenshots.

## 7 · The plugin is untouched, and the release

- [ ] Nothing under `scripts/`, `hooks/`, `skills/` or `agents/` reads or names the folder
- [ ] README: a link to the site on the first screen. The "what it runs and sends" page under `docs/`: one line saying the plugin does not use the website folder. PRIVACY.md: the two sentences from the scope
- [ ] The changelog says the site exists
- [ ] Version 1.0.1 in `.claude-plugin/plugin.json` and `package.json`, CHANGELOG entry, pull request, merge, tag `v1.0.1`, GitHub release

**Check:** `npm test` passes without the site's packages installed, and no existing test is edited except the ones that pin the release version or the newest changelog entry; `grep -rn "website/" scripts hooks skills agents` prints nothing; and a fresh `/plugin install phaseproof@phaseproof` in an empty Claude Code config folder reports 1.0.1 and `doctor` passes.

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
