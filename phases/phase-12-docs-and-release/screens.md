# Phase 12 screens

These are images for the README and the launch, not app screens. Each is drawn in `phaseproof.pen` in the colours and type already used there, and exported in light and dark unless noted.

| # | Image | Size | What a reader must get from it in five seconds |
|---|---|---|---|
| 1 | Header | 1280 x 480 | The name, and one line: the AI builds in phases, code stays locked until you approve, and you get proof |
| 2 | Phase flow | 1280 wide | The steps of one phase in order, with the new proof step between build and gate, and which steps are the owner's |
| 3 | Roles | 1280 wide | Three jobs (read, build, review), the Claude model on each by default, and a second reviewer slot filled by another company's model |
| 4 | Simulation | 1280 wide | A box drawn as sealed: the app, a database, a queue and a mock inside it; the real internet outside with a crossed line; one door to the host |
| 5 | Before and after | 1280 wide | Two columns, the same scenarios run on old and new code, one row marked "changed" with the two values |
| 6 | Proof report | 1280 wide | A real screenshot of the sample report: verdict at the top, one test case open with its steps, a screenshot and a video |
| 7 | Hosts | 1280 wide | The tools phaseproof runs in, grouped by level: tested live, built from the docs, advisory |
| 8 | LinkedIn swimlane, redrawn | 1200 x 1500, dark only | The existing three-lane picture with the proof step and the outside reviewer added |

## Rules for all of them

- Words on an image are ones a new reader knows. No file names except `scope.md` and `tasks.md`, which the README introduces first.
- Every image has one thing the eye reaches first: the lock, the changed row, the verdict.
- Text contrast of at least 4.5 to 1 in both themes.
- Nothing on an image claims more than the README does. The simulation picture does not say "secure"; the hosts picture shows levels, not ticks.
- Image 6 is never drawn by hand. If the real report looks bad in a screenshot, that goes to the owner as a finding against phase 11; it is not patched here, and not painted over.
