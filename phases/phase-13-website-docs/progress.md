# Phase 13 progress

Built on 2026-12-22, on branch `feat/docs-website`. Merged as #49 and released as 1.0.1 on 2026-12-22.

## Built

- `website/`: VitePress 1.6.4 and three fontsource packages, its own lockfile, pnpm 11.22.0. Installs with `--ignore-scripts` and builds; nothing is made at the repo root.
- `website/scripts/sync-docs.mjs` and `pages.mjs`: the copy, the link rules and the sidebar, plain Node. Test: `tests/website-sync.test.mjs`.
- Theme, home page, 404 page, `og.png`, `llms.txt`, sitemap. Test of the built pages: `website/tests/built.test.mjs`.
- `.github/workflows/docs-check.yml` and `docs.yml`, and a Dependabot entry for `website/`. `actionlint` and `zizmor --offline` report nothing.
- Warm-up of each mock in `scripts/lib/sim/session.mjs`. Test: `tests/sim-warm.test.mjs`.
- Version 1.0.1, changelog, README, PRIVACY.md, decision 0009 Accepted.

Small things the plan did not name:

- VitePress reads inline code as a Vue template, so `{{name.field}}` in the changelog broke the build. The config marks inline code `v-pre`.
- One bare `<file>` in the 0.14.0 changelog entry is now in backticks.
- The sample report links are written with the `/phaseproof/` base by the copy script, because VitePress adds no base to a link that has a target.
- The 404 page's text and links are drawn in the browser. The built `404.html` holds no text of its own, as is usual for VitePress.
- The theme keeps the light or dark choice in the browser's local storage. It sets no cookie.

## Size

`git diff --numstat` against the plan commit `4f7f57b`, lockfile and this file not counted: 1,149 lines added. 41 files, of which 20 are not Markdown. 15 of the rest are the docs pages that got their three header lines.

`README.md` is 12,050 bytes (phase 12 aimed at 12,000; no test asserts it).

## Checks

| Command | Result |
|---|---|
| `node --test tests/website-sync.test.mjs` | 17 pass, 0 fail (Node 22; with the warm-up test also on Node 20) |
| `pnpm --dir website install --frozen-lockfile --ignore-scripts` | exit 0 |
| `pnpm --dir website build` | exit 0 |
| `node --test website/tests/built.test.mjs` | 12 pass, 0 fail |
| `npm test`, without the site's packages | 1040 tests, 1036 pass, 0 fail, 4 skipped |
| `grep -rn "website/" scripts hooks skills agents` | prints nothing |

A dead link added to a guide by hand stops the build with `docs/guide/start-a-project.md: the link ./no-such-page.md points at nothing in the repository`.

A local install (`claude plugin marketplace add <this folder>`, empty config folder) reports 1.0.1 and `doctor` exits 0. The check from GitHub is still to do after the merge.

## The site in a browser

`pnpm preview`, opened by Playwright 1.65.2 in `mcr.microsoft.com/playwright:v1.65.2-noble` (plain `docker run`). The pictures are in `_launch/phase13-images/`, which git ignores:

| Picture | What it shows |
|---|---|
| `search.jpg` | "kickoff" in the search box. "Start a project" is the third and sixth result, after "Adopt an existing project" and a changelog entry |
| `report.jpg` | The chat report, reached by clicking from the guide. Its video played: 2.4 s of 3.48 s after 2.5 s |
| `home-light.jpg`, `home-dark.jpg` | Home page in both themes |
| `guide-light.jpg`, `guide-dark.jpg` | A guide with a picture pair: one picture shown in each theme |
| `phone.jpg`, `404.jpg` | 390 px wide, and a wrong address |

Computed values matched the table: paper `#F4EFE6` and `#161513`, ink `#1D1B18` and `#EFE9DE`, Fraunces 600, Inter 400 and 600, JetBrains Mono 400. Every request went to the preview server and no other host. The one console error was the 404 itself.

## The live site

Merged at 20:45 IST. `https://speedsharmaai.github.io/phaseproof/guide/start-a-project` answered 200 after 43 seconds; the deploy run took 45 seconds. The home page, a guide, a reference page, `sitemap.xml`, `llms.txt`, the changelog and both sample reports answer 200, and a wrong address 404.

The same browser script, on the live site: "kickoff" lists "Start a project" second, now that the changelog is out of the search. The chat report opened from the guide and its video played. No request went to another host. The two live pictures replaced `search.jpg` and `report.jpg`.

A fresh install from GitHub in an empty config folder reports 1.0.1, and `doctor` exits 0.

## Warm-up, measured

On a prepared copy of `examples/orders` with the planted rounding change (`prepare-example.mjs orders --proof --patch planted/rounding.patch --changes order-total`, `TMPDIR` in a scratch folder). Load average 10 to 30, so not a quiet laptop.

First `POST /v1/charges` to the payments mock after a fresh `sim up`, curl's own time:

| Round | Without the warm-up | With it | The warm-up's own requests (`GET /`) |
|---|---|---|---|
| 1 | 383 ms | 101 ms | 350, 42 ms |
| 2 | 670 ms | 68 ms | 496, 15 ms |
| 3 | 555 ms | 82 ms | 440, 30 ms |

The second request took 5 to 22 ms in every case. So asking for `/` removes most of the delay and not all of it: the stub's own path is still 5 to 10 times slower the first time than the second. That is far below the example's 2 s timeout.

`sim compare`, three times, each from `sim down`:

| Run | `broker-restart` in both before runs | "still slow" lines | Result |
|---|---|---|---|
| 1 | passed | 0 | exit 1: `payments-500` failed in the second before run, see below. 1 changed, 11 unchanged, 455 s |
| 2 | passed | 0 | exit 0: 1 changed (`order-total`), 12 unchanged, 354 s |
| 3 | passed | 0 | exit 0: 1 changed (`order-total`), 12 unchanged, 328 s |

Images built for these runs and the Playwright image were removed afterwards.

## Found and fixed: a request on a closed connection

In compare run 1, step 2 of `payments-500` (the first request to the app after the fault step) ended with `UND_ERR_SOCKET`. The step before it passed, and so did the same scenario in the first before run.

`fetch` keeps a connection open for the next request. The docker calls between two steps block the process, so when they take longer than the app's keep-alive time (5 s in Node), the process has not yet seen that the app closed the connection, and uses it again. Tried in a small script: a plain Node server, a POST, a blocked wait, another POST, six times each.

| Wait | Kept connection | `connection: close` |
|---|---|---|
| 4.5 s | 6 of 6 | 6 of 6 |
| 5.5 s | 6 of 6 | 6 of 6 |
| 7 s | 3 of 6, the rest `ECONNRESET` | 6 of 6 |

Requests now send `connection: close`, unless the scenario sets that header itself. This was the likely cause of the failed run. The failed run itself was not repeated.

The changelog page is also left out of the site's search, where its entries came up between the guides.

## Code review

Round 1, commit `0c5f712`: FAIL with one major and 11 minors. The major: `llms.txt` said the gate works in four other agents, and it is three. Fixed, with these minors: a test for Ctrl-C during the warm-up, a printed line when a mock's list of calls cannot be cleared, the connection rule in the scenario docs, "keep the clone" in the Codex steps, the GitHub icon given as a drawing so the theme never asks another host for it, a test that the search index exists, inline styles read by the no-other-host test, a clear message for a `[name]:` link line and for a bad percent sign, a test for links that leave the repository, and a 10 minute limit on both workflows. A user's own stub that answers `GET /` and keeps state is asked by the warm-up too; the guide says so.

A throwaway pull request (#50, closed) with `[x](./no-such-page.md)` in a guide failed `docs-check` with `docs/guide/start-a-project.md: the link ./no-such-page.md points at nothing in the repository`.

Round 2, commit `af3f10d`: PASS, four minors. CodeQL had three high alerts on the way `website/tests/built.test.mjs` read HTML; those lines are rewritten. The journal is now cleared with `curl -f`, so an error answer from the mock is said too.

## The last Docker runs

With the final code, on the prepared orders example:

| Laptop | Result |
|---|---|
| Busy, load above 20 | exit 1 in 685 s: `charge-called-once` got 202 for 201. The mock had answered the charge, but the step took about 4 s and the app gives up on payments after 2 s |
| Quiet | exit 0 in 431 s: `order-total` changed, 12 unchanged |

`npm test`, quiet: 1043 tests, 1039 pass, 0 fail, 4 skipped. The timing test `hostile 1 MB inputs finish the whole run in seconds` failed once under load (6.1 s against its 5 s).

## Found, not fixed

- The warm-up asks for `/`, which does not warm a stub's own path completely (table above).
- `documentationUrl` in `.claude-plugin/plugin.json` still points at the README.
