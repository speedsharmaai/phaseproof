# Phase 13 tasks

How logixia does it, for reference while building: `website/` with VitePress, a `.vitepress/config.mts` that sets the base path, clean addresses, local search, the edit link and the sidebar; a theme folder that extends the default theme with a stylesheet of brand colours; `public/` for the icon; one workflow that checks pull requests and one that deploys from `main` with the upload-pages-artifact and deploy-pages actions. The local copy is at `~/Documents/webcoderspeed/npm-packages/logixia/website` and its two workflows are `docs-check.yml` and `docs.yml`. Read them; do not copy logixia's wording, colours or components.

## 1 · Check the listing first

- [ ] Run the Anthropic directory's validator, or the plugin scanner the repo was checked with before, on a branch that has an empty `website/package.json` and lockfile. Record what it says
- [ ] Look up, from Claude Code's plugin docs, whether a plugin installed from a repository gets the whole repository or can leave folders out. Note the page in `docs/learnings.md`
- [ ] If the validator raises a new hold, switch to the second shape in decision 0009 (site source on a `site` branch) and say so in `progress.md` before going on

**Check:** `progress.md` has the validator's output and one sentence saying which shape the phase is built in.

## 2 · The site package

- [ ] `website/package.json`: private, pnpm pinned through `packageManager`, scripts for `dev`, `build`, `preview` and `sync`. VitePress and the three font packages are the only dependencies
- [ ] `website/pnpm-lock.yaml` committed
- [ ] `website/.vitepress/config.mts`: base `/phaseproof/`, clean addresses, title, description, local search, edit link to `docs/` on GitHub, last-updated from git, nav with Guide, Reference and Changelog
- [ ] `website/.vitepress/sidebar.ts`: read the page files, take `title` and `order` from the top of each, build the Guide and Reference sidebars
- [ ] `website/README.md`: the five commands, and the rule that pages are edited in `docs/`, never in `website/`
- [ ] `.gitignore`: the site's `node_modules`, build output, cache and the copied pages

**Check:** In `website/`: `pnpm install --frozen-lockfile --ignore-scripts && pnpm build` exits 0 and writes `index.html` under `.vitepress/dist/`.

## 3 · One source for the words

- [ ] `website/scripts/sync-docs.mjs`: copy `docs/guide/`, `docs/reference/` and the changelog into the site's source folders; rewrite links between them so they work on the site; fail with the file name when a page has no `title` or `description` at its top
- [ ] `build` and `dev` run it first. The copies are never committed
- [ ] Each page under `docs/guide/` and `docs/reference/` gets `title`, `description` (160 characters or fewer) and `order` lines at its top. GitHub shows these as a small table above the page, which is acceptable
- [ ] Links in the docs that point at files outside `docs/` (the README, a script) become links to GitHub on the site

**Check:** `node --test tests/website.test.mjs` passes: after a sync, the number of pages in the site's guide and reference folders equals the number under `docs/guide/` and `docs/reference/`; a doc page with no `description` makes the sync exit non-zero and name the file; and a link from one guide to another resolves to a site address without `.md`.

## 4 · Colours, type, light and dark

- [ ] `website/.vitepress/theme/index.ts` extending the default theme, and `custom.css` setting VitePress's colour and font variables from phaseproof's values, for light and for dark
- [ ] Fraunces for headings, Inter for text, JetBrains Mono for code, from packages that ship the font files, so nothing is fetched from a font service
- [ ] `website/public/`: the icon and the logo mark, as SVG
- [ ] Body text contrast of at least 4.5 to 1 in both themes, checked on the built pages

**Check:** The built home page and one guide page, opened in the phase 10 browser container or a local browser in light and in dark, show the phaseproof colours and fonts; the page's network log has 0 requests to any host other than the site's own.

## 5 · The home page, plain

- [ ] `website/index.md`: the name, the one-sentence description, the install commands for Claude Code and for the Codex CLI, and three links: start a project, adopt an existing one, what the gate cannot stop
- [ ] No hero art and no custom components. Phase 14 replaces this page

**Check:** The built home page has the two install blocks and the three links, and each link opens a page.

## 6 · Check and publish

- [ ] `.github/workflows/docs-check.yml`: on pull requests that touch `docs/`, `website/`, the changelog or the workflow itself. Install with the lockfile and scripts off, sync, build. The build fails on a dead link
- [ ] `.github/workflows/docs.yml`: on pushes to `main` that touch the same paths, and by hand. Build, upload the Pages artifact, deploy. Full git history is fetched so last-updated dates are right
- [ ] Every action pinned to a commit. `permissions: {}` at the top, then per job only what it needs: `contents: read` to build, `pages: write` and `id-token: write` to deploy
- [ ] Dependabot watches `website/`
- [ ] The planner turns Pages on for the repository with the source set to GitHub Actions

**Check:** A pull request that adds `[x](./no-such-page.md)` to a guide gets a failing `docs-check`. After this phase merges, the deploy run is green and `curl -s -o /dev/null -w "%{http_code}" https://speedsharmaai.github.io/phaseproof/` prints 200, and the same for one guide page and one reference page.

## 7 · The plugin is untouched

- [ ] The root `test` script still runs only phaseproof's tests
- [ ] Nothing under `scripts/`, `hooks/`, `skills/` or `agents/` reads or names `website/`
- [ ] README: a link to the site near the top, and one line under "What it runs and sends" saying the website folder is not used by the plugin. PRIVACY.md: the site is static, sets no cookies, loads nothing from other hosts, and GitHub serves it
- [ ] CHANGELOG entry

**Check:** `node --test` passes in full with no existing test edited; `grep -rn "website" scripts hooks skills agents` prints nothing; and a fresh `/plugin install phaseproof@phaseproof` in an empty Claude Code config folder reports the current version and `doctor` passes.

## Traps in this phase

- The base path. On GitHub Pages the site lives under `/phaseproof/`, so every asset and link has to respect it. The dev server uses the same base, so a link that works locally without it will break when published.
- VitePress treats a dead link as a build failure, which is wanted, but links to files it does not know (the repo's README, a script) also count. The sync script turns those into GitHub links before the build sees them.
- `fetch-depth: 0` in the publish workflow, or every page says it was last updated at the time of the build.
- Pages has to be set to "GitHub Actions" before the first deploy run, or the deploy job fails with a message that does not say why.
- The frontmatter lines added to the docs show up on GitHub as a table at the top of each page. Keep them to three lines.
- A lockfile inside a plugin repository is exactly what the first task is there to check. Do not skip it because the build works.
- Fonts from a package are large. Ship the weights the site uses and nothing else.
