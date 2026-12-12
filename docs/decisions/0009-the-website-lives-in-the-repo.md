# 0009 - The website lives in the repo and is published by GitHub Pages

**Status:** Proposed · 2026-12-12

**Applies to:** website/, .github/workflows/docs.yml, .github/workflows/docs-check.yml

## Context

The owner wants a website for phaseproof, done the way it was done for logixia: a docs site with a designed landing page, on GitHub Pages.

Logixia's setup is a `website/` folder in the library's repository, built with VitePress, with its own package file and lockfile. One workflow builds it on every pull request and fails on a dead link. Another deploys it to GitHub Pages when `main` changes. That site has been live since October 2026 and has needed no hosting, no secret and no manual deploy.

phaseproof differs from logixia in two ways that matter here.

First, its README says it has no dependencies and installs nothing. That is true of the plugin's code and is part of why people trust a hook from a stranger.

Second, the repository is the plugin. Claude Code installs it from the repository root, and the Anthropic directory scans it. Earlier, a lockfile at the root was avoided on purpose because the directory's review could hold a listing over it.

The words of the docs will already exist as Markdown under `docs/guide/` and `docs/reference/` when the site is built.

## Decision

The site's source lives in `website/` in this repository, as a separate package, built with VitePress and installed with pnpm.

The pages are the files under `docs/`. A script copies them into the site at build time. They are written once and never edited inside `website/`.

Two workflows, as in logixia: a check on pull requests, and a deploy to GitHub Pages from `main`. Actions are pinned to commits and each job gets the least permission it needs.

The address is `speedsharmaai.github.io/phaseproof`.

Nothing in the plugin (the script, the hooks, the skills, the agents) reads `website/`. The no-dependency rule keeps meaning what it meant: phaseproof's own code.

Before anything is built, the directory's validator is run against a branch with the site's package file and lockfile in place. If that raises a new hold, the site's source moves to a branch of its own, `site`, with the same two workflows reading the docs from `main`. Everything else in this decision stays the same.

## Consequences

- One repository, one pull request for a change to a feature and its docs, and the site is rebuilt by the merge.
- No hosting bill, no server, no secret. GitHub serves the pages.
- Anyone who installs the plugin also receives the site's source files. They are small text files and nothing runs them.
- The site's packages need the same care as any dependency: a lockfile, Dependabot, scripts off at install.
- A static site sets no cookies and collects nothing, so the privacy page gains one short paragraph and no caveats.
- If the fallback is taken, docs and site source sit on different branches, and a contributor has to be told where the theme lives.

## Alternatives considered

- **A separate repository for the site**: keeps the plugin repository spotless, but the address would carry the other repository's name, and docs changes would need two pull requests.
- **The README and GitHub's rendering of `docs/` only**: nothing to build, and no search, no landing page and nothing that looks like a product.
- **A hosted docs service**: quicker to start, a third party to depend on, and the owner's rule is free tools.
- **A hand-written static site**: no build dependency at all, but search, the sidebar and dead-link checking would have to be written and kept working.
