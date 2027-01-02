# Phase 19 - unnoticed changes at the gate

**This is a draft.** It was cut out of phase 18 on 2027-01-02, has not been reviewed as a phase of its own, and is finished when phase 18 has shipped. It does not know the second command of phase 18, `--then`, yet: whether the config gets a key for it is decided then.

**Goal:** In a project that uses phaseproof, the list of unnoticed changes reaches the code reviewer and the gate without anybody having to ask for it.

**Done when:** In a project whose config names a test command for it, the gate warns about each unnoticed change, or that the check was not run on this code, and still closes the phase.

## In scope

| Item | Notes |
|---|---|
| The config keys `unnoticed.test` and `unnoticed.setup` | `test` turns the check on for a project's phases. Both are signed with the approval. A config without them keeps the hash it has, so old approvals stay valid. `approve` prints both, as it prints the checks, so the owner sees what they sign. Each is one command as text: anything else is refused by `approve` and by the command, and `doctor` warns about it. When one changed after the approval, the message that closes code names them next to the checks, doc paths and roles |
| The record | In a tracked project: `.phaseproof/runs/phase-NN-unnoticed.json`, with the base, the commands, every part with its result, and the fingerprint of the code it saw. Only a run on the approval's base with the signed commands writes it; any other run prints its result and leaves the record alone. Listed in `docs/reference/files.md` under the records that may still change in 1.x. Outside a tracked project nothing is written |
| The gate | Warns about each unnoticed or not loaded change, gives the number that were inconclusive and not tried, and says when the check was not run or saw older code. It never blocks on them, and says nothing in a project without the key |
| The skills and the code reviewer | The build skill and the quick skill run the command before each review, also the one after a fix, when the config has the key. In the build skill the builder gets the list once before the first review, adds the tests that are plainly missing, and the command runs again. The reviewer gets the list and writes a section `## Unnoticed`, one line for each entry: `needs a test` or `fine`, and why. One that needs a test is a major and never a blocker, so the list cannot stop the gate through the review either. The script does not read this section |
| Order in the build skill | `unnoticed` runs after `check` and before `proof`, because the builder may add tests from the list and a proof has to be of the final code |
| Without `--test` | The command uses the one in the config before it looks at `npm test` |
| Docs | The config reference, the files reference, the guide page of phase 18, the changelog |
| Release 1.3.0 | Two new optional keys and a new record, all additions under ADR 0008 |

## Out of scope

- Blocking the gate. A clean refactor is unnoticed too, and rightly so. Blocking would teach people to write tests that only restate the code. Look at it again when there are records from real phases.

**Touches:** src/, scripts/, bin/, agents/, skills/, tests/, README.md, PRIVACY.md, CHANGELOG.md, package.json, .claude-plugin/

**Used by:**
- src/phase/parsers.ts
- src/phase/io/config-hash.ts
- src/phase/io/records.ts
- src/gate/io/closed.ts
- src/gate/io/write.ts
- src/hosts/closed-words.ts
- src/reviews/io/run.ts
- src/closing/io/approve.ts
- src/closing/io/checks.ts
- src/closing/io/gate.ts
- src/closing/io/warnings.ts
- src/closing/gate-words.ts
- src/closing/approval-notes.ts
- src/closing/io/require.ts
- src/install/io/doctor-config.ts
- src/install/io/doctor-phase.ts
- src/cli/io/commands/init.ts (keeps keys it does not know when it writes the config)
- src/cli/io/commands/roles.ts (keeps keys it does not know when it writes the config)
- src/cli/io/commands/status.ts
- tests/config-binding.test.ts (signs configs without the new keys, whose hash stays the same)
- tests/docs.test.ts (wants every config key and command documented, which this phase does)
- tests/old-records.test.ts (reads configs and approvals of older versions, which have neither new key)

**Removes tests:** none

**Proof:** none

**Changes behaviour:** none

**Locked tests:** tests/unnoticed-gate.test.ts

**Gate runs:**
- node tooling/build.ts --tests
- node --test .build/tests/unnoticed-gate.test.mjs

**Budget:** to be set when phase 18 has shipped

## Decisions

- **The gate reads a record and does not run the check.** A full run takes minutes. phaseproof's own suite takes 154 seconds, so 20 parts would take 50 minutes. The docs tell people to name a quick test command.
- **The test waits in this folder.** `npm test` runs every test in `tests/`, and this one fails until the phase is built. It moves there on the branch of this phase.
