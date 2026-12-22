# Phase 13 - the docs as a website on GitHub Pages

**Goal:** phaseproof's guides and reference are a real website at `speedsharmaai.github.io/phaseproof`, with search and a sidebar, built from the same Markdown files that live in the repo, and published by itself whenever `main` changes.

**Done when:** `https://speedsharmaai.github.io/phaseproof/` answers 200; every page under `docs/guide/` and `docs/reference/` has a page on the site (the two counts are equal, checked by a test); typing "kickoff" into the site's search box lists the "start a project" guide; both sample proof reports open from the site and the chat one plays its video; a pull request that adds a link to a page that does not exist fails its docs check; a push to `main` that touches the docs is live within 10 minutes with no manual step; pasting the site's address into a link preview shows a title, a description and an image; a simulation run has an answer from every mock before its first scenario starts; and a fresh install of the plugin from GitHub reports version 1.0.1 and passes `doctor`.

## Who this is for

Someone who heard about phaseproof and wants to read how it works before installing anything. A README on GitHub is one long page; they want a site they can search and link to. This is the same step logixia took with its own website.

## In scope

| Item | Notes |
|---|---|
| `website/` | A separate small package inside the repo, built with VitePress, with its own `package.json` and lockfile. The same layout logixia uses |
| One source for the words | The site's pages are the Markdown files under `docs/guide/` and `docs/reference/`, plus the changelog. A script copies them into the site before each build. Nobody writes a page twice |
| The copy script | Plain Node with no packages, so the plugin's own tests can run it on Linux, macOS and Windows. It copies the pages, carries each page's last change date across from git, and rewrites links by four rules (below) |
| Links, rule 1 | A link to another guide or reference page becomes a site address |
| Links, rule 2 | A link to a file that exists elsewhere in the repo (the README, a script, a decision record) becomes a link to that file on GitHub. The same goes for a folder. External addresses and same-page anchors are left alone |
| Links, rule 3 | A link to anything that does not exist stops the copy and names the page and the link. A dead link is never turned into a GitHub link |
| Links, rule 4: images and the sample report | Pictures the docs use, and the folder `docs/sample-proof/`, are copied into the site's own files, so they are served by the site and not fetched from GitHub. Where the docs have a light and a dark version of a picture, the site shows the one that matches its theme |
| Sidebar from the files | Made from the pages that exist, ordered by an `order` line at the top of each page. There is no list to keep in step by hand |
| Search | VitePress's built-in local search. Nothing is sent to a search service |
| Links back | Each page has "Edit this page on GitHub", pointing at the real file under `docs/`, and its last-changed date |
| Clean addresses | `/phaseproof/guide/start-a-project`, no `.html` |
| A plain home page | Title, one sentence, install commands and links into the guides. The designed landing page is phase 14 |
| phaseproof's colours and type | The site's colour and font settings use the same values as the README images: the paper and ink tones, the green accent, Fraunces for headings, Inter for text, JetBrains Mono for code. Fonts are served from the site itself |
| Light and dark | Both, following the reader's system, with a switch |
| Link previews and search engines | A title, a description and a canonical address on every page; the tags link previews read; a preview image (the README's header picture until phase 14 draws a proper one); a sitemap; a page for a wrong address; and `llms.txt`, a plain-text list of the main pages for AI tools |
| Check on every pull request | A workflow builds the site when a pull request touches the paths listed in task 5, runs the checks on the built pages, and fails on a dead link |
| Publish on `main` | A workflow builds and deploys to GitHub Pages when `main` changes under the same paths |
| Turning Pages on | The repository's Pages setting is switched to "GitHub Actions" once, by the planner, at the start of the build |
| What the plugin user gets from the site | Nothing new runs because of the website. The folder is source files only; the hook, the script and the skills do not touch it |
| One product fix, for 1.0.1 | A mock's first answers are slow while its Java process warms up, although its health check already passes. An app with a short timeout can then fail the first scenario for no fault of its own. The simulation warms each mock before the first scenario |
| A second product fix, found while checking the first | A scenario request could go out on a connection the app had already closed, after a slow docker step, and fail. Each request now opens its own |
| Docs and privacy | The README links to the site. The "what it runs and sends" page under `docs/` says the plugin never uses the website folder. PRIVACY.md says the site's own pages set no cookies and load nothing from other hosts, and that GitHub, which serves them, logs visitors' addresses as any web host does |
| Release | Version 1.0.1, changelog, tag and GitHub release |

## Out of scope

- The designed landing page and its preview image. Phase 14.
- A custom domain. The address is the GitHub Pages one until the owner buys a domain.
- Versioned docs (a copy of the site per release). One site, for the latest release.
- Analytics of any kind.
- Articles or a blog section.
- Structured data for search engines beyond the basics above.
- A `robots.txt`. On an address under `github.io/phaseproof/` crawlers do not read one.

**Removes tests:** none

**Locked tests:** tests/website-sync.test.mjs, website/tests/built.test.mjs

**Gate runs:**
- node --test tests/website-sync.test.mjs
- pnpm --dir website install --frozen-lockfile --ignore-scripts
- pnpm --dir website build
- node --test website/tests/built.test.mjs

**Budget:** 1,300 lines, 30 files (the lockfile is not counted)

## Decisions

- The site lives in this repository, in `website/`, as logixia's does. See `docs/decisions/0009-the-website-lives-in-the-repo.md`.
- The site may have dependencies. The no-dependency rule is about phaseproof's own code: the script, the hooks, the skills. `website/` is a separate package that nothing in `scripts/` imports, and its packages are installed only by someone building the site and by the two workflows.
- pnpm, with the version the root `package.json` already pins, and a committed lockfile. Workflows install with scripts turned off. The repository already carries lockfiles for the example apps from phase 06, so this adds no new kind of file.
- The warm-up asks for an ordinary path, because the health check's own path is already warm when the trouble happens. It is skipped in an online run, where the mock passes every request on to the real vendor. A mock that stays slow is reported and does not fail the run: the scenarios decide that.
- The words stay in `docs/`. Copying at build time keeps GitHub's own rendering of `docs/`, the README's links and phase 12's tests on the docs all working as they are.
- Two kinds of test, in two places. The copy script has no packages, so its test sits with the plugin's tests and runs on every system. Checks on the built pages need the site's packages, so they sit in `website/tests/` and run in the docs workflow after a build, never in the plugin's own test run.
- Dates come from the files under `docs/`, not from the copies. The copies are not in git, so the script reads each source page's last commit date and hands it to the site.
- Every action in the two workflows is pinned to a commit, with the least permissions each job needs, the same as the repo's other workflows.
