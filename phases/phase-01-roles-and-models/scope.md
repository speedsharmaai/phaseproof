# Phase 01 - roles and models

**Goal:** One section of one JSON file says which model does which job, the defaults fit the Claude models of December 2026, and changing one line moves a role to another model without touching the plugin.

**Done when:** In a test project, setting the code reviewer to `haiku` in `.phaseproof/config.json` (not that role's default, and a model every plan has) and running a build makes the reviewer's start carry the model `haiku` (seen in the hook's own record of the call, which shows the model that was asked for); `phaseproof roles` prints all 7 roles with their model and effort; changing a role after approval closes code until the owner approves again; and in a project with no `roles` section the hook does nothing when an agent starts, so it behaves exactly as 0.9.1 does, with all 243 existing tests still passing.

## Who this is for

Anyone using phaseproof today. Right now the models are fixed inside the plugin's agent files, and the only way to change one is to copy a file into `~/.claude/agents/`. Someone on a plan without Opus is stuck; someone who wants the strongest reviewer for a risky phase cannot ask for it.

## In scope

| Item | Notes |
|---|---|
| `roles` in `.phaseproof/config.json` | Seven roles: researcher, explorer, builder, doc reviewer, design reviewer, code reviewer, ship verifier. Each has a model and an effort |
| Defaults | Haiku 5.5 reads, Sonnet 5.5 builds, Opus 5.5 reviews. Same shape as today, on the current models. Effort is always written out, because the documented defaults differ between pages |
| `phaseproof roles` | Prints the table: role, model, effort, and where the value came from (default or config) |
| `phaseproof roles set <role> <model> [--effort <level>]` | Changes one role. Accepts `haiku`, `sonnet`, `opus`, `fable` and the five effort levels |
| Presets | `phaseproof roles preset default`, `lean` and `max`. Lean keeps every role on Sonnet or below, for plans without Opus. Max builds on Opus and reviews on Fable |
| The hook applies the role | Only in a project whose config has a `roles` section. When Claude starts one of phaseproof's agents there, the hook sets that call's model and effort from the roles. This is enforced by the hook, not requested in a prompt |
| No `roles` section | The hook leaves agent starts alone. The models come from the plugin's agent files, and a user's own copy in `~/.claude/agents/` still wins, as the README says today |
| Roles are part of what the owner signs | When the config has a `roles` section, the full table of seven (what each role resolves to, defaults included) is stored in the approval and hashed into it. `approve` prints it. A change afterwards closes code, like changing a check command |
| The signed table is the one that runs | Once a phase is approved, the hook takes the model and effort for the builder, the code reviewer and the other working roles from the approval, not from the config. An edit to the config cannot change which model checks the code until the owner approves again |
| Reviews that come before a signature | The doc reviewer and the design reviewer work before an approval, so they take their model from the config as it stands, and each start is recorded. `approve` prints the model the last recorded doc reviewer start used, and a warning when it differs from the one being signed. It is information for the owner, not a refusal |
| The gate checks it too | The gate refuses when any reviewer start recorded since the approval used a model or effort other than the signed one, and when the config's roles have problems |
| Reviewer weaker than builder | `approve` and `doctor` warn when any reviewer is on a lower tier than the builder. A warning, not a refusal: it is the owner's choice |
| Review history | Each saved review records the model and effort the hook applied. The hook writes that record under `.phaseproof/runs/`, which the agent cannot write |
| `doctor` | Warns about `CLAUDE_CODE_SUBAGENT_MODEL` and `CLAUDE_CODE_SUBAGENT_EFFORT`, which override the roles, and explains the "model not available on your plan" failure with the preset that fixes it |
| Agent files | Frontmatter updated to the same defaults, so the plugin still works where hooks are disabled |

## Out of scope

- Models from other companies. Phase 02.
- Running phaseproof inside tools other than Claude Code. Phase 03.
- Choosing a model automatically from how hard the phase looks. The owner chooses.
- Full model IDs such as `claude-opus-5-5`. Aliases only in this phase, because the per-call model setting in Claude Code accepts aliases only.

**Removes tests:** none

**Locked tests:** tests/roles.test.mjs

**Gate runs:** node --test tests/roles.test.mjs

**Budget:** 1,300 lines, 14 files (raised after the first build and again after the second fix round, which added its own tests. phaseproof's own budget counts code and tests and leaves out docs; the first figure of 500 lines did not allow for an acceptance test larger than the code it tests)

## Decisions

- One file. Roles go into the existing `.phaseproof/config.json` next to the checks, not into a second file. See `docs/decisions/0001-one-config-file-roles-signed-with-the-phase.md`.
- Sonnet still builds and Opus still reviews by default, even though Claude Code now starts sessions on Opus 5.5. Anthropic describes Sonnet as the model for "lighter, well-scoped tasks", and a phase with a scope and a task list is exactly that. Keeping the builder one tier below the reviewer is the point of the plugin.
- Fable is never a default. On some plans it bills to usage credits, so a plugin that picked it silently would spend the user's money. It is one command away for a phase that deserves it.
- A role the config does not mention uses its default. A `roles` section with an unknown role or model is refused by `approve` with the exact key, not ignored.
- Old approvals stay valid. The roles are added to the approval's hash only when the config has a `roles` section, so nobody who upgrades mid-phase finds their code closed.
- The hash is over what the roles resolve to, not over the text in the file. If a plugin update changes a default that a signed project relies on, the reviewer has changed, so code closes until the owner approves again.
- The roles govern phaseproof's own agents. If the session hands a review to some other agent, the roles do not apply to it; the README says so.
- Whether a hook that changes an agent start's input also skips a permission prompt set to "ask" could not be tested: such a rule never fired in a headless session. The hook sets no decision of its own, which is the right shape, and a refusing rule was shown to still refuse. The README lists this as untested.
- In this phase the model behind a docs or design review is shown, not enforced. Two builds tried to make `approve` refuse a docs review made on an unsigned model, and three code reviews each found a way round: in Claude Code the session itself saves the review text, so nothing ties that text to the reviewer that wrote it. The check was removed instead of patched a third time. The model that checks the code after approval is enforced, by the signed table and the gate. The docs review gets the same strength in phases 02 and 03, where the script fetches reviews itself and knows which model it called.
- What phaseproof can promise is the model it asked for. Claude Code may quietly re-run a flagged request on an older model, and a subagent gives no record of that. The README will say so in plain words.
- The whole phase rests on Claude Code accepting a model and an effort on the call that starts an agent. Its tool lists both today, and task 3 starts with a probe that proves it on a live session before anything is built on it. If the probe shows neither changing the call nor refusing a mismatched one works, the phase cannot be built as scoped: stop and take it to the owner. If only effort is not honoured, effort becomes advice in the role table and `roles` marks it "not applied".
- The default model for each role is frozen for the 1.x line (decision 0008), so the rule above about a changed default cannot fire on an ordinary upgrade. It exists so that if a default ever has to change, signed projects notice instead of silently getting a different reviewer.
