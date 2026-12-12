# Phase 01 tasks

In every Check up to phase 03, `phaseproof <command>` stands for `node <this repo>/scripts/phaseproof.mjs <command>`. The short command arrives in phase 03.

## 1 · Read and check roles

- [ ] `scripts/lib/roles.mjs`: the seven role names, their defaults, the four model tiers in order, the five effort levels
- [ ] `loadRoles(root)`: defaults merged with the config's `roles`. Returns the table plus a list of problems (unknown role, unknown model, unknown effort), each naming its key
- [ ] `configHash` includes the resolved table of all seven roles, and only when the config has a `roles` section
- [ ] The three presets as data in the same file

**Check:** `node --test tests/roles.test.mjs` passes its reading cases: no `roles` section gives the 7 defaults; one overridden role changes only that row; `"code-reviewer": {"model": "gpt"}` is reported as `roles.code-reviewer.model`; and an approval made before this phase still counts as unchanged.

## 2 · Commands

- [ ] `phaseproof roles` prints role, model, effort and source, aligned in columns
- [ ] `phaseproof roles set <role> <model> [--effort <level>]` writes the one key and prints the new row
- [ ] `phaseproof roles preset <name>` writes all seven and prints the table
- [ ] After any change on an approved phase, the command says that code is now closed until the owner approves again
- [ ] `approve` prints one line with the roles that differ from the defaults, and a warning when a reviewer sits on a lower tier than the builder
- [ ] `approve` refuses a config whose roles have problems, naming the first

**Check:** In a temp project: `phaseproof roles set code-reviewer fable --effort high && phaseproof roles` shows `code-reviewer  fable  high  config` (this only writes the config; nothing is run on Fable), and `phaseproof roles preset lean` followed by `phaseproof approve 01` prints the reviewer-below-builder warning zero times (all on Sonnet) and lists the roles it signed.

## 3 · The hook sets the model

- [ ] Probe first, with a throwaway plugin and headless `claude -p`: what a `PreToolUse` hook receives when an agent is started (tool name, the agent type field, any model and effort fields), and whether returning a changed input is honoured for that tool
- [ ] Add the agent-start tool to the hook's matcher. In a project whose config has a `roles` section, for calls to `phaseproof:*` agents, return the input with `model` and `effort` set from the roles. With no `roles` section, return nothing
- [ ] If Claude Code does not honour a changed input for this tool, fall back to refusing a call whose model does not match, with a reason that states the model to use. Record which of the two this version does in `docs/learnings.md`
- [ ] Calls to any other agent are left alone, and so is everything in a project without `.phaseproof/state.json`
- [ ] The hook writes the applied role, model and effort to `.phaseproof/runs/roles-applied.jsonl`, which file tools and shell commands from the agent are already refused, so the review history can pick it up

**Check:** With headless Claude Code in a temp project whose config sets the code reviewer to `haiku`: after `/phaseproof:build` reaches the review step, `.phaseproof/runs/roles-applied.jsonl` holds a `code-reviewer` start with model `haiku`, and `.phaseproof/runs/reviews.jsonl` has a new line whose `model` is `haiku`. In a second temp project with no `roles` section, the same build leaves no `roles-applied.jsonl`.

## 4 · Agent files, skills and doctor

- [ ] Agent frontmatter: keep `haiku`, `sonnet`, `opus` and the explicit `effort` lines; fix any wording in the agent bodies that names a model version
- [ ] `skills/build`, `phase`, `design`, `quick`, `ship`: one added line each saying the models come from the roles and where to change them. No model names in the skills
- [ ] `doctor`: warn when `CLAUDE_CODE_SUBAGENT_MODEL` or `CLAUDE_CODE_SUBAGENT_EFFORT` is set, alongside the existing forced-model warning; report roles problems; report a reviewer below the builder
- [ ] `status` shows a `roles` line only when they differ from the defaults
- [ ] `templates/` and kickoff: the first `config.json` kickoff writes has no `roles` section; the three-line summary mentions `phaseproof roles`

**Check:** `node --test` passes in full (the 243 earlier tests plus the new ones), and `CLAUDE_CODE_SUBAGENT_EFFORT=low phaseproof doctor` prints one warning that names the variable.

## 5 · Changelog and release notes

- [ ] CHANGELOG entry for 0.10.0, written for a user: what they can now change, the three presets, what happens to an approved phase when they change a role
- [ ] PRIVACY.md: one line under "What it stores" for the role record in `runs/`
- [ ] README "Model routing": the current model names, the `roles` section, the three presets, and that a `roles` section takes over from a copy in `~/.claude/agents/`
- [ ] README "What it runs and sends": the hook now also runs when an agent starts, and writes `runs/roles-applied.jsonl`

**Check:** The CHANGELOG entry names every new command in this phase, and `grep -c "roles" PRIVACY.md` is at least 1.

## Traps in this phase

- The per-call model setting takes an alias, not a full model ID. Accepting `claude-opus-5-5` in the config and passing it through would fail at the moment a reviewer starts, which is the worst time to find out.
- A hook that returns a changed input may also be read as approving the call. Check in the probe that it does not skip a permission prompt the user would otherwise get, the same way the 0.9 context note was checked.
- A plan that lacks a model does not fall back; the agent fails. The skills should recognise that failure text and point at `roles preset lean` instead of retrying.
- A project with a `roles` section no longer honours a user's own agent copy in `~/.claude/agents/` for the model, because the hook sets it per call. That is a behaviour change for anyone who used both; say it in the changelog.
- Changing roles writes to `config.json`, which the agent is allowed to edit. That is fine only because the change is signed at approval. Do not add any path that lets a role change take effect on an approved phase without closing code.
- The matcher change touches every agent start in every session with the plugin installed. Keep the no-state-file exit as the first line of work, and measure the hook's time on that path.
