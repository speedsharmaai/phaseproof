# 0005 - The proof report is a folder, written for a manual tester

**Status:** Proposed · 2026-12-12

**Applies to:** scripts/lib/proof/, templates/proof/

## Context

The owner wants one HTML file to share, with the test cases, screenshots and videos, so a manual tester can see what was checked and verify it themselves.

Video is the problem with "one file". Putting a video inside HTML as text makes it a third larger, and a page with a few of them takes a long time to open. Playwright's own report is a folder for this reason.

The readers are not developers. A tester needs steps and expected results in plain words. An owner needs one verdict.

Evidence is also where secrets leak: response bodies, headers, logs.

## Decision

The default output is a folder: `index.html` and an `assets/` folder beside it. It opens from disk with the network off and makes no outside requests.

`--zip` writes that folder as one file to send. `--single-file` embeds everything in the HTML when the total is under 25 MB.

The page is written for the tester first: plain-word steps taken from a sentence every scenario step must carry, expected and actual side by side, evidence under each case, raw details folded away.

Each case has a "check it yourself" box. Ticks and notes stay in the tester's browser and can be exported. The gate does not read them.

Secrets are replaced when the report is built, and a test with a planted secret guards it.

Everything from the project is escaped before it reaches the page.

## Consequences

- The thing people forward is usually the zip, which is one file, so the owner's "one file" is met without the slow page.
- Small runs can still be a single HTML file.
- Scenario authors, human or agent, must write a plain sentence per step. That is extra work, and it is the part the tester reads.
- The report is not a sign-off system. Teams that need tester approval recorded will ask for more.
- phaseproof now writes its own zip files, about 80 lines, to stay dependency-free.

## Alternatives considered

- **One HTML file always**: simplest to explain, unusable past a few videos.
- **Allure or another report tool**: richer, but it needs Java or an install, and it is written for developers.
- **Playwright's HTML report as the deliverable**: already there for browser tests, but it knows nothing about message flows, failure scenarios or before and after, and it is not written for a tester.
- **PDF**: easy to send, cannot hold video.
