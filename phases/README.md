# Phases: the road to 1.0

A phase is done when its "Done when" line is true on the running system, not when its code compiles.

phaseproof 0.9 does one thing: it keeps Claude Code from writing code until the owner approves the plan, and it has the work checked by a reviewer. Phases 01 to 16 make it three things bigger, and give it a website. Phases 17 to 19 come after them.

1. **Any model.** One JSON file says which AI builds and which AIs review. Phases 01 and 02.
2. **Any tool.** The same write gate works in the Codex CLI, and in three more agents at a lower level of support. Phases 03 and 04.
3. **Proof you can watch.** For a system that already exists, phaseproof maps the stack, runs it sealed in Docker with mocks, runs the same scenarios against the old image and the new one and shows what changed, breaks it on purpose, and hands a tester one report with screenshots and video. Phases 05 to 11.

Phase 12 rewrites the README, redraws the images and releases 1.0. Phases 13 and 14 put the docs on a website at `speedsharmaai.github.io/phaseproof`, with a landing page designed in Pencil, the way logixia's site was done. Phase 16 gives the docs pages the same design; it was planned after 15 and is built before it. Phase 15 rewrites phaseproof's own code in TypeScript, in small files, with nothing changed for users.

Phases 17 to 19 are the first after the road to 1.0. The first two each add a command that works in someone's repository without setting phaseproof up first. Phase 17 lists the files that use what was changed and were not changed themselves, and lets a plan say which files a phase may change. Phase 18 shows which parts of a change no test would miss, and phase 19 brings that list to the gate.

## Order

| Phase | Ships as | What the owner can do afterwards | Why it comes here |
|---|---|---|---|
| [01 roles and models](phase-01-roles-and-models/scope.md) | 0.10 | Choose the model for each job in one file; current Claude models by default | Smallest change, and everything after it reads the same config |
| [02 outside reviewers](phase-02-outside-reviewers/scope.md) | 0.11 | Add a second reviewer from OpenAI, DeepSeek, Gemini or a local model | Needs the roles from 01. Builds the owner-only list that later phases add to |
| [03 the Codex host](phase-03-codex-host/scope.md) | 0.12 | Run the write gate in the Codex CLI, with reviews the script fetches | Needs providers from 02, because outside Claude Code every review is reached through one |
| [04 more hosts, from their docs](phase-04-more-hosts/scope.md) | 0.13 | Install the gate in three more agents, labelled as untested live | Small, uses the adapter shape from 03, and can be dropped without touching anything else |
| [05 stack map](phase-05-stack-map/scope.md) | 0.14 | Read one page listing every database, queue and outside API a project talks to | Nothing can be simulated until it is known. Useful on its own |
| [06 example apps](phase-06-example-apps/scope.md) | no release | Run two small real systems from the repo | Phases 07 to 11 need real behaviour to simulate, compare and break |
| [07 simulation environment](phase-07-sim-environment/scope.md) | 0.15 | Start the whole system in Docker with the internet cut off and outside APIs mocked | Built from the map in 05, proven on the example from 06 |
| [08 scenarios, before image against after image](phase-08-scenarios-and-compare/scope.md) | 0.16 | See how the old image behaved and how the new one behaves, with the comparison signed at approval | Needs the environment from 07 |
| [09 failures and the network switch](phase-09-failures-and-network/scope.md) | 0.17 | See how the system behaves when a replica, a broker or a vendor goes down; check mocks against the real API | Adds one kind of step to the runner from 08 |
| [10 browser evidence](phase-10-browser-evidence/scope.md) | 0.18 | Get a video and screenshots of each screen flow, and a flag when a screen changed | One more kind of step, and one more container inside the seal |
| [11 proof report](phase-11-proof-report/scope.md) | 0.19 | Hand a manual tester one report, and have the gate ask for it | Collects everything 07 to 10 produce |
| [12 docs, images, 1.0](phase-12-docs-and-release/scope.md) | 1.0.0 | Set phaseproof up from the README alone | After the features, so the docs describe what exists |
| [13 the docs as a website](phase-13-website-docs/scope.md) | 1.0.1 | Read and search the guides at a web address, republished on every merge | Needs the guide and reference pages from 12 |
| [14 the landing page](phase-14-website-landing/scope.md) | 1.0.2 | Send someone one link that explains phaseproof in a screen | Designed in Pencil, then built on the site from 13. The owner's launch posts wait for it |
| [16 the docs pages, designed](phase-16-docs-design/scope.md) | 1.0.3 | Read a guide or the reference on a phone or a laptop in the landing page's design | Needs the landing page's type and colours. Before 15, so the refactor stays last |
| [15 TypeScript](phase-15-typescript/scope.md) | 1.0.4, 1.0.5 | Open any file of phaseproof's code and understand it alone | Last, because it touches every file and the phases before it still add some |
| [17 who depends on this](phase-17-who-depends-on-this/scope.md) | 1.1.0 | See which untouched files a change can break, in any repository, with one command; keep a phase to the files it was approved for | First after 1.0, because it comes from a real outage. Useful before a plan or an approval exists, which is where new people stop |
| [18 unnoticed changes](phase-18-unnoticed-changes/scope.md) | 1.2.0 | See which changes the tests would not miss, in any JavaScript or TypeScript repository, with one command | Uses the base and the command without setup from 17. Its test is on the branch of the phase until it is built |
| [19 unnoticed changes at the gate](phase-19-unnoticed-at-the-gate/scope.md) | 1.3.0 | Have the code reviewer and the gate told which changes no test would miss | A draft, cut out of 18 to keep that one small. Needs its command, and the trial in 18 is done |

Budgets in each scope are measured the way phaseproof measures them: code and tests together, docs left out. Phase 01 showed the first guesses were low, because its acceptance test came out twice the size of its code. The budgets of later phases are re-set when each is about to start.

Each phase is one pull request, and one release where the table names one, following the flow already used for 0.2 to 0.9: branch, build with tests in the same change, review rounds until a PASS, green CI on Linux, macOS and Windows, squash merge, tag. Phase 15 is the exception. It is too large to review at once, so its scope splits it into ordered pull requests, and `main` can be installed after each.

No phase reaches forward. Each one's "Done when" can be checked with only the phases before it.

## Rules that hold in every phase

**1. No dependencies in what phaseproof ships.** Plain Node, version 20 and up. Anything heavier (Docker, a mock server, a browser) is the project's, and phaseproof drives it from the outside. The example apps, the website and, from phase 15, the build tools have their own packages, and nothing that ships imports them. The source is in `src/`; the files under `scripts/` and `bin/` are built from it by `node tooling/build.ts` and committed, so a change to `src/` carries the rebuilt files with it.

**2. Nothing changes until the owner turns it on.** A project on 0.9 that adds no roles, allows no provider, installs no other host and writes no `**Proof:**` line runs its phases as before, and its approvals stay valid. The guard on owner-only actions and on phaseproof's own records is the exception: it got stricter for every project in 0.10 and 0.12, and the changelog names the commands it now refuses. Every phase keeps the earlier tests passing with no test file edited, with five exceptions. A phase that releases moves the release pins: the version, the newest changelog entry, and a position counted from the top of the changelog. What those tests check stays the same. Phase 12 may also point a test at the page a README paragraph moved to, with the pattern unchanged. Phase 15 may change how a test reaches the code, as its scope lists, and not what the test expects, apart from the exceptions its scope names. Phases 17 and 18 may each add their new command to the recorded help and the golden cases; what those tests expect of everything else stays the same. Phase 18 may also add its new page to the list of guides, to the name of the test that counts them, and to the number of pages the website test counts, with that test's name and comment.

**3. The script proves, the agent does not report.** Reviews the script fetches, simulation runs and proof records are written by the script into files the agent cannot edit, and the gate checks them against hashes the script recorded.

**4. What the owner signs is what runs.** Roles and reviewers are part of the approval from the release that introduces them. The simulation's files are part of it whenever a phase asks for proof. Changing any of these afterwards closes code.

**5. The config is not consent.** The agent can edit the config. Anything that sends data out or changes who holds the gate needs an owner-only action, not a line in a file.

**6. Say what it cannot do, in the same release.** A phase that changes what phaseproof runs, writes or sends updates the README and PRIVACY.md in that release, and every limit goes in plain words: tools that fail open, reviewers that cannot run tests, what the seal check cannot see, what an agent set on cheating can still do. phaseproof stops drift, not intent.

**7. Tests ship with the code.** Every function arrives with its test in the same change. Each phase lists acceptance tests that are locked at approval.

## Decisions

- [0001 One config file, and roles are signed with the phase](../docs/decisions/0001-one-config-file-roles-signed-with-the-phase.md)
- [0002 Outside reviewers are called by the script](../docs/decisions/0002-outside-reviewers-are-called-by-the-script.md)
- [0003 One judge, many host adapters](../docs/decisions/0003-one-judge-many-host-adapters.md)
- [0004 Simulation runs on the project's Docker](../docs/decisions/0004-simulation-runs-on-the-projects-docker.md)
- [0005 The proof report is a folder](../docs/decisions/0005-proof-report-is-a-folder.md)
- [0006 Simulation files are signed when used as proof](../docs/decisions/0006-simulation-files-are-signed-when-used-as-proof.md)
- [0007 Owner-only actions, on every host](../docs/decisions/0007-owner-only-actions-on-every-host.md)
- [0008 What 1.0 promises](../docs/decisions/0008-what-1-0-promises.md)
- [0009 The website lives in the repo and is published by GitHub Pages](../docs/decisions/0009-the-website-lives-in-the-repo.md)
- [0010 TypeScript source, with the built files committed](../docs/decisions/0010-typescript-source-with-built-files-committed.md)

They are marked Proposed until the owner has read this plan.

## The line

Four points where the plan stops and the owner decides, instead of pushing on. Each is a Check inside a phase, so it gets measured and not argued about.

**In phase 03.** Its end-to-end check runs the real Codex CLI three times in a row. If that cannot be made to pass, 0.12 ships with Codex at the "built from the docs" level and says so, and the work moves on. Phases 01 to 04 are a complete release on their own: phaseproof for any model and any tool.

**In phase 08.** Its last check takes a prepared copy of the orders example with a planted change and runs the before-and-after compare five times. Every run has to be sealed, report the one planted change, and report nothing noisy; the first, starting with no images built, has to finish in under 10 minutes on the owner's laptop. If that cannot be met, simulation does not become a gate requirement. Phases 09 and 10 do not run, and phase 11 shrinks to a report built from runs a person started by hand. (It was met, and phases 09 to 11 shipped.) A simulation people cannot trust is worse than none, because it gets ignored and then the gate asks for it anyway.

**In phase 17.** Its first section measures the list of dependent files on public repositories it has not seen. If the file that is known to belong is among the first ten in fewer than half of the tries, or less than three times as often as by luck, or the owner finds fewer than 3 of 10 lists worth reading, or the median run takes over 5 seconds, finding files by name is dropped. The phase then ships the two scope lines, and the command works only inside a phase.

**In phase 18.** Its first section tries the idea with a rough script on 20 real commits. If the owner finds fewer than 3 of the 10 commits by coding agents to have an unnoticed change worth a question, or more than 30% of the parts are inconclusive, or the median commit takes over 5 minutes, nothing else in the phase is built, and phase 19 is dropped. (It was tried on 2027-01-02. In well-known open-source projects it found nothing that counts. In ten commits from the owner's own projects it found five, with 26.5% inconclusive and a median of 5 and a half minutes. The owner decided to go on, with two changes that are in its scope.)

## The one number

Proposed, for the owner to change: within 30 days of the owner's launch posts, which go out after phase 14, five people who are not the owner have opened an issue, a discussion or a post that shows phaseproof running on their own repository. Earlier research found phaseproof's problem is reach, not features. This plan adds features, so it needs a number that is about other people.
