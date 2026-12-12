# Phase 13 - the docs as a website on GitHub Pages

**Goal:** phaseproof's guides and reference are a real website at `speedsharmaai.github.io/phaseproof`, with search and a sidebar, built from the same Markdown files that live in the repo, and published by itself whenever `main` changes.

**Done when:** `https://speedsharmaai.github.io/phaseproof/` answers 200; every page under `docs/guide/` and `docs/reference/` has a page on the site (the two counts are equal, checked by a test); searching the site for "approve" finds the approval guide; a pull request that adds a broken link fails its docs check; a push to `main` that touches the docs is live within 10 minutes with no manual step; and a fresh install of the plugin from GitHub still reports its version and passes `doctor`.

## Who this is for

Someone who heard about phaseproof and wants to read how it works before installing anything. A README on GitHub is one long page; they want a site they can search and link to. This is the same step logixia took with its own website.

## In scope

| Item | Notes |
|---|---|
| `website/` | A separate small package inside the repo, built with VitePress, with its own `package.json` and lockfile. The same layout logixia uses |
| One source for the words | The site's pages are the Markdown files under `docs/guide/` and `docs/reference/`, plus the changelog. A small script copies them into the site before each build. Nobody writes a page twice |
| Sidebar from the files | The sidebar is made from the pages that exist, ordered by an `order` line at the top of each page. There is no list to keep in step by hand |
| Search | VitePress's built-in local search. Nothing is sent to a search service |
| Links back | Each page has "Edit this page on GitHub" and a last-updated date from git |
| Clean addresses | `/phaseproof/guide/start-a-project`, no `.html` |
| A plain home page | Title, one sentence, install commands and links into the guides. The designed landing page is phase 14 |
| phaseproof's colours and type | The site's colour and font settings come from the same values as the README images: the paper and ink tones, the green accent, Fraunces for headings, Inter for text, JetBrains Mono for code. Fonts are served from the site itself, not from a font service |
| Light and dark | Both, following the reader's system, with a switch |
| Check on every pull request | A workflow builds the site when a pull request touches `docs/` or `website/`, and fails on a dead link |
| Publish on `main` | A workflow builds and deploys to GitHub Pages when `main` changes under `docs/`, `website/` or the changelog |
| Turning Pages on | The repository's Pages setting is switched to "GitHub Actions" once, by the planner, at the start of the build |
| What the plugin user gets | Nothing new runs for them. The folder is source files only; the hook, the script and the skills do not touch it |
| README and PRIVACY.md | The README links to the site. PRIVACY.md says the website is static, sets no cookies and loads nothing from other sites |

## Out of scope

- The designed landing page, the social preview image and the search-engine extras. Phase 14.
- A custom domain. The address is the GitHub Pages one until the owner buys a domain.
- Versioned docs (a copy of the site per release). One site, for the latest release.
- Analytics of any kind.
- Articles or a blog section.

**Removes tests:** none

**Locked tests:** tests/website.test.mjs

**Gate runs:** node --test tests/website.test.mjs

**Budget:** 700 lines, 20 files

## Decisions

- The site lives in this repository, in `website/`, as logixia's does. See `docs/decisions/0009-the-website-lives-in-the-repo.md`.
- The site may have dependencies. The no-dependency rule is about phaseproof's own code: the script, the hooks, the skills. `website/` is a separate package that nothing in `scripts/` imports, and its packages are installed only by someone building the site and by the two workflows.
- pnpm, with the version pinned, and a committed lockfile. Workflows install with scripts turned off.
- The words stay in `docs/`. If the site's copy were the original, the README's links and the tests from phase 12 would point at a folder that only makes sense after a build. Copying at build time keeps GitHub's own rendering of `docs/` working too.
- Every action in the two workflows is pinned to a commit, with the least permissions each job needs, the same as the repo's other workflows.
- The first build task is a check, not code: confirm against the Anthropic directory's validator that a `website/` folder with a lockfile raises no new hold on the plugin listing. If it does, the site's source moves to its own branch, `site`, and the publish workflow reads the docs from `main` and the site from there. The decision record covers both shapes.
