# Models and reviewers

## Model routing

![haiku reads, sonnet builds, opus judges.](../../.github/assets/routing-light.png#gh-light-mode-only)
![haiku reads, sonnet builds, opus judges.](../../.github/assets/routing-dark.png#gh-dark-mode-only)

Every agent has a model and an effort, so you never switch with `/model` by hand. Cheap models read, the default model builds, the strong model judges. The defaults, on the Claude 5.5 models:

| Agent | Model | Effort | Job |
|---|---|---|---|
| researcher | haiku | medium | web lookups with sources |
| explorer | haiku | medium | read-only codebase map |
| builder | sonnet | medium | code and tests for one phase |
| doc-reviewer | opus | high | scope and tasks |
| design-reviewer | opus | high | screen exports against screens.md |
| code-reviewer | opus | high | diff against the phase, runs checks |
| ship-verifier | sonnet | medium | dry run, boot, health and live checks |

This follows Anthropic's own split: Haiku 5.5 for simple tasks, Sonnet 5.5 for lighter, well-scoped coding, Opus 5.5 for complex reasoning ([model config docs](https://code.claude.com/docs/en/model-config)). Reviewers run on a stronger model than the builder because a model is bad at catching its own mistakes. Claude Code now starts sessions on Opus, and phaseproof still builds on Sonnet: a phase with a scope and a task list is the well-scoped work Sonnet is for, and keeping the builder one tier below the reviewer is the point.

Each agent also carries a senior role and judges from the user's seat: the design reviewer checks what a new user understands in the first five seconds, the code reviewer reads as the on-call engineer and the next maintainer, the doc reviewer checks that the phase names who it is for and what they can do afterwards.

### Changing a model: the `roles` section

Add a `roles` section to `.phaseproof/config.json`, or use the commands:

```
phaseproof roles                                   # the table, with where each value came from
phaseproof roles set code-reviewer fable --effort high
phaseproof roles preset lean                       # default | lean | max
```

```json
{ "roles": { "code-reviewer": { "model": "fable", "effort": "high" } } }
```

A role you do not mention keeps its default. Models are `haiku`, `sonnet`, `opus` and `fable`; efforts are `low`, `medium`, `high`, `xhigh` and `max`. Aliases only: Claude Code takes nothing else when it starts an agent, so a full model ID is refused instead of failing when a reviewer starts.

- `default` writes the table above. `lean` keeps every role on Sonnet or below, for a plan without Opus. `max` builds on Opus and reviews on Fable. Fable is never a default: on some plans it bills to usage credits.
- The roles are signed with the phase. `approve` prints the ones that differ from the defaults and warns when a reviewer is on a lower tier than the builder. Changing a role afterwards closes code until the owner approves again, like changing a check command.
- With a `roles` section, the hook sets the model and effort on each phaseproof agent as Claude Code starts it, and writes what it asked for to `.phaseproof/runs/roles-applied.jsonl`. Once a phase is approved, the hook uses the table stored in the approval, not the config, so editing the config cannot change what a reviewer runs on until the owner approves again; an approval made without a `roles` section, or by an older version, has no table and the hook leaves its agent starts alone. The doc reviewer and the design reviewer work before a signature, so they take their model from the config as it stands, and every start is recorded. Which model made a docs or design review is recorded and shown at approval (`approve` prints the model of the last recorded doc-reviewer start, with a warning when it differs from the one being signed). It is not enforced in this release: in Claude Code the session itself saves the review text, so nothing ties that text to the reviewer that wrote it. The model that checks the code after approval is enforced. `gate` refuses when a reviewer start recorded since the approval differs from the signed role, and when the roles have an unknown role, model or effort. This takes over from a copy of an agent in `~/.claude/agents/`, which no longer decides the model in that project. Without a `roles` section nothing changes: the models come from the plugin's agent files, and your own copy in `~/.claude/agents/` still wins.
- The roles govern phaseproof's own agents only. If a session hands a review to some other agent, the roles do not apply to it.
- Not tested: whether changing an agent start's input also skips a permission prompt set to "ask". A rule set to deny was shown to still refuse; an ask rule never fired in a headless session. The hook sets no permission decision of its own.
- The record of agent starts (`runs/roles-applied.jsonl`; `init` and `approve` write `runs/roles-applied.jsonl -text` to `.phaseproof/.gitattributes` so a clone with autocrlf does not change its bytes) is matched by position: the approval stores how many lines it held and a hash of them, and the gate refuses when the record no longer begins with those lines. After anything that rewinds or merges `.phaseproof/` (a checkout of it, a stash, a branch switch, a merge), the owner approves again. The shell guard also refuses commands that name `.phaseproof/state.json`; a command that reaches it without naming its path (for example `cd .phaseproof && ...`) is not caught, and a hook that cannot read the phase leaves the working roles on the agent files' own models, but when the file exists and the project shows a `roles` section or a record file, it records the start with no phase and the model the call asked for, and the gate refuses it. The gate does not notice when no reviewer start was recorded after an approval, so a start made while the folder or the state file is moved aside (`mv .phaseproof .pp`, or the file replaced by another valid phase with `roles` removed for that start) is not seen.
- The shell guard refuses any Bash command that names `roles-applied.jsonl`, reads of that file included, but not one that builds the file name from pieces (for example `$(printf roles-)applied.jsonl`). It is a guard against drift, not against an agent set on cheating.
- What phaseproof can promise is the model it asked for. Claude Code may quietly re-run a flagged request on an older model, and a subagent leaves no record of that. `CLAUDE_CODE_SUBAGENT_MODEL` and `CLAUDE_CODE_SUBAGENT_EFFORT` can override the roles; `doctor` warns when either is set.
- A plan that lacks a model does not fall back: the agent fails. Run `phaseproof roles preset lean` and approve again.
- Where hooks are disabled, the agent files' own model and effort apply, so the plugin still works, with the defaults.

## Outside reviewers

A second reviewer can be an AI from another company: the Codex CLI, a model on your own machine through Ollama or LM Studio, or any service that speaks the OpenAI chat format (OpenAI, DeepSeek, Gemini, OpenRouter, Groq). It sits beside the Claude reviewer, never in its place, and phaseproof calls it itself, so its reply never passes through the agent being reviewed.

Whether a second model family finds more bugs is not settled. One 2026 study found a top cross-model reviewer no better on average than the same model in a fresh session, though each caught errors the other missed; another found Claude's review helped Codex's drafts while Codex's review hurt Claude's. So an outside reviewer is a second opinion, and it is advisory unless you mark it required.

```json
{
  "roles": {
    "code-reviewer": [
      { "model": "sonnet", "effort": "high" },
      { "provider": "ollama", "model": "llama3.1:8b", "required": true }
    ]
  },
  "providers": { "ollama": { "baseUrl": "http://localhost:11434/v1" } }
}
```

- `code-reviewer` and `doc-reviewer` take a list. The first entry is always the tool's own reviewer (Claude, in Claude Code) and has no `provider`. Outside reviewers come after it, each with the model name written in the role, and `"required": true` if the gate needs its PASS. A one-entry list is the same as writing the entry alone. On a plan without Opus, set the first reviewer to Sonnet and add a required outside reviewer next to it.
- A first entry can name a provider too (`{ "provider": "claude", "model": "opus" }`). Then the script fetches that review everywhere, Claude Code included, the session no longer saves it, and the gate takes only the fetched file. `claude` is a built-in provider like the others: the owner allows it first. It runs `claude -p` in plan mode with the model the role names; see its limit below.
- Built-in providers: `codex`, `ollama`, `lmstudio`, `openai`, `deepseek`, `gemini`, `openrouter`, `groq`, `claude`. Each is a few lines you can copy and change under `providers`; `phaseproof providers` lists them. They carry no model name and no price. An HTTP provider has a `baseUrl`, a `keyEnv` (the name of the environment variable with the key, or `null` for a local server), optional `headers`, a `maxChars` limit and a `timeoutMs`. A command provider has a `command` list with `{model}`, `{out}` and `{prompt}` placeholders, `input` (`stdin` or `arg`), `maxChars` and `timeoutMs`.
- The config alone never sends anything. The owner runs `/phaseproof:allow <provider>`, which shows where the provider points and what it will see, and records its settings (and, for a command, the full path of the program) in `.phaseproof/approvals/providers.json`, a file Claude's tools cannot write. A provider that is not allowed, or whose settings changed since, is never called. `allow --remove <provider>` undoes it.
- `phaseproof review docs` and `phaseproof review code` build the brief (the reviewer instructions, scope.md, tasks.md, the bound facts, and for code the diff since the approval's base plus new untracked files that git does not ignore), call each allowed outside reviewer, and save each reply word for word to `.phaseproof/reviews/phase-NN-<kind>.<provider>.md` with one line added at the top. HTTP reviewers get text only and are told so. Command reviewers run in your project folder in read-only mode, can read files and run the tests, and phaseproof compares `git status` before and after and warns if anything changed. Files that look like secrets (`.env*`, `credentials*`, anything under `.aws/`, `.npmrc`, `.netrc`, `id_rsa*` and the other `id_*` keys, and `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.crt`, `*.cer`, `*.jks`, `*.keystore`, `*.kdbx`) and binary files are left out of the brief, and the brief lists their names. A brief over the provider's `maxChars` is refused with its size and the three largest parts, never trimmed.
- The script counts the rounds. A reviewer is called again only when what it reviews changed since its last call, and at most three times per phase and kind. After that `review` refuses until the owner runs `allow` for that provider again.
- For each review the script records the provider, model, a hash of the saved file and a fingerprint of the code (or docs) it saw, in `.phaseproof/runs/outside-reviews.jsonl`, a chain where each line carries the hash of the one before and the allow record holds the count and the last hash. `approve` needs a PASS from every required outside doc reviewer made against the current docs, and prints each outside reviewer (name, model, where it runs, required or advisory). `gate` needs, for each required outside code reviewer, a file whose hash matches the record, a PASS, and a fingerprint equal to the current code; it names the reviewer that is missing or failing. An advisory FAIL is a gate warning with its first three blockers. A required reviewer failing its third round lets `block` stop the phase. A quick approval (`approve --quick`) skips the docs review, so it also skips the required outside docs reviews; the code reviews still gate. What is caught: a record file in `.phaseproof/` that was deleted, cut, appended to, or had a line changed makes `review` and `gate` refuse, because the chain and the count in `providers.json` no longer agree. The owner runs `allow` again, which starts the record afresh and keeps the damaged file next to it. What a rewind of the whole of `.phaseproof/` (a checkout, a reset, a branch switch) can and cannot do: it puts the record and its anchor back together, so they agree, and the in-tree record forgets the later rounds. That is why the script also keeps, in the repository's common git directory (`.git/phaseproof/outside-rounds.json`), a count of calls per phase, kind and provider and the keys already asked (provider, kind, a fingerprint of the input and a hash of the allowed settings). The cap uses the larger of the two counts, and `review` refuses an input that either place says was asked, so a rewind gives back neither a round nor a second answer for the same input. The review file and its verdict come back with the checkout, though, so a rewound FAIL is the old FAIL. `allow` clears both places. The file lives in the common git directory, so linked worktrees share one count; a submodule keeps its own. Deleting that file, or working without git, leaves only the in-tree record. Anyone who rewrites the chain and its anchor together can fake a record, and phaseproof does not claim otherwise. `status` and `report` show each reviewer's verdict and round.

What this does not do:

- A command-line reviewer is an agent in your project folder. It can read every file there, including files that look like secrets, and the read-only mode is that tool's own flag. `allow` says so in those words.
- It is not proof against an agent set on faking a review: it could answer on a local model's port with its own server, or swap the program behind a recorded path. phaseproof stops drift, not intent.
- Keys are read from the environment and never written to a file or printed. Environment variables are visible to every command the agent runs, and phaseproof cannot hide them.
- The protection of the review files, `providers.json` and the record is a text match, like the one on gate records. A shell command that reaches them without naming them is not caught, which is why the gate checks hashes and the chain and does not rely on the match.
- The owner-only rule (`approve`, `allow`, `install`, `uninstall`) is 0.10's rule for the script path, extended to every action on the list: a command is refused wherever `phaseproof.mjs`, an optional quote, whitespace and the action appear, and also when one part of it (split at `;`, `&&`, `||` and newlines) contains `xargs`, the script's file name and the action as a word. It is a text match. It wrongly refuses anything that quotes the script-path form (`grep "phaseproof.mjs approve" notes.md`) and `echo approve | xargs grep "phaseproof.mjs"` (xargs, the file name and the word in one pipeline). That pattern alone does not catch a script name built by a command (`node $(echo /p/scripts/phaseproof.mjs) approve`), a quoted action word (`phaseproof.mjs "approve"`) or a backslash-newline before the action, but the word rule (described under Other tools) runs beside it and refuses all three. Still not caught: a name or action built from a variable (`p=phaseproof; node $p.mjs approve`) and anything that does not name the tool. The short name (`phaseproof approve`) and package runners are guarded by the word rule described under Other tools.
- A small local model may ignore the output format. A reply with no `VERDICT:` line is saved and counted as "no verdict", and the gate does not pass it. Ollama and LM Studio cut a brief that is longer than the model's context without saying so, so their built-in `maxChars` is low; raise it for a model with a longer context.
- A provider outage holds the gate when that reviewer is required. Make it advisory in the roles and approve again if you have to go on.
