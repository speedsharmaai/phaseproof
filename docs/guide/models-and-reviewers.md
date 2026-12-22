---
title: Models and reviewers
description: "Choose which model does each job, and add a reviewer from another AI company."
order: 3
---

# Models and reviewers

You want to choose which model does each job, or to have an AI from another company check the work as well.

> The commands on this page use the short name `phaseproof`. With only the plugin installed, ask Claude to run them, or see [how to get the short name](../reference/commands.md).

![Haiku reads, Sonnet builds, Opus reviews, and a second reviewer can come from another company.](../../.github/assets/roles-light.png#gh-light-mode-only)
![Haiku reads, Sonnet builds, Opus reviews, and a second reviewer can come from another company.](../../.github/assets/roles-dark.png#gh-dark-mode-only)

Cheap models read, the default model builds, the strong model judges. A reviewer is a stronger model than the builder because a model is bad at catching its own mistakes. Each reviewer also reads from someone's seat: the code reviewer as the on-call engineer and the next maintainer, the design reviewer as a new user in the first five seconds, the doc reviewer asking who the phase is for and what they can do afterwards.

This follows Anthropic's own split ([model config docs](https://code.claude.com/docs/en/model-config)). Claude Code now starts sessions on Opus, and phaseproof still builds on Sonnet: a phase with a scope and a task list is well-scoped work.

## See what runs on what

```
$ phaseproof roles
role             model   effort  source
researcher       haiku   medium  default
explorer         haiku   medium  default
builder          sonnet  medium  default
doc-reviewer     opus    high    default
design-reviewer  opus    high    default
code-reviewer    opus    high    default
ship-verifier    sonnet  medium  default
```

## Change a model

```
$ phaseproof roles set code-reviewer fable --effort high
role             model   effort  source
...
code-reviewer    fable   high    config
...
```

Or take a preset: `phaseproof roles preset lean` keeps every role on Sonnet or below, `max` builds on Opus and reviews on Fable, and `default` goes back. Fable is never a default, because on some plans it bills to usage credits.

It writes a `roles` section in `.phaseproof/config.json`, which you can also edit by hand. The keys are in [config.json](../reference/config.md). Only the short names work, because Claude Code takes nothing else when it starts an agent.

## When a model change needs your approval

Roles are signed with the phase. `approve` prints the ones that differ from the defaults, and warns when a reviewer is on a lower tier than the builder. Changing a role afterwards closes code until you approve again.

Once a phase is approved, the hook sets each agent from the table in your approval, not from the config, so editing the config changes nothing. The doc and design reviewers work before you sign, so they take the config as it is. Which model made those two reviews is recorded and shown when you approve, with a warning if it differs. It is not enforced: in Claude Code the session saves the review text, so nothing ties the text to the reviewer.

An approval made without a `roles` section, or by a version before 0.10, holds no table. The hook then leaves the agents it starts alone.

The model that checks the code after approval is enforced. `gate` refuses when a reviewer started with a model other than the one you signed, and when a role, model or effort is unknown.

Without a `roles` section nothing changes. The models come from the plugin's agent files, and your own copy in `~/.claude/agents/` still wins. With one, that copy no longer decides the model in the project.

### What this cannot promise

- phaseproof promises the model it asked for. Claude Code may quietly re-run a flagged request on an older model, and a subagent leaves no record of that.
- `CLAUDE_CODE_SUBAGENT_MODEL` and `CLAUDE_CODE_SUBAGENT_EFFORT` can override the roles. `doctor` warns when either is set.
- A plan without a model does not fall back; the agent fails. Run `phaseproof roles preset lean` and approve again.
- Where hooks are disabled, the agent files' own model and effort apply, so the plugin still works with the defaults.
- The roles govern phaseproof's own agents only. A review you hand to another agent is outside them.
- Not tested: whether changing an agent start also skips a permission prompt set to "ask". A rule set to deny still refused; an ask rule never fired in a headless session. The hook sets no permission decision of its own.

### The record of agent starts

Every start is written to `.phaseproof/runs/roles-applied.jsonl`. Your approval stores how long it was and a hash of those lines, and the gate refuses when the record no longer begins with them. So after anything that rewinds or merges `.phaseproof/` (a checkout, a stash, a branch switch, a merge), approve again. `init` and `approve` mark the file `-text` in `.phaseproof/.gitattributes`, so a clone with autocrlf does not change its bytes.

The record has gaps:

- A start made while the folder or the state file is moved aside is not seen, and the gate does not notice when no reviewer start was recorded after an approval. An example is `mv .phaseproof .pp`, or a state file swapped for another valid phase with `roles` removed.
- A shell command that reaches `state.json` without naming its path (`cd .phaseproof && ...`) is not caught. A hook that cannot read the phase leaves the agents on their own models. If the state file exists and the project has a `roles` section or a record file, it still records the start, with no phase, and the gate refuses it.
- The shell guard refuses any command that names `roles-applied.jsonl`, reads included, but not one that builds the name from pieces (`$(printf roles-)applied.jsonl`). It stops drift, not an agent set on cheating.

## Add a reviewer from another AI

It can be the Codex CLI, a model on your own machine through Ollama or LM Studio, or any service that speaks the OpenAI chat format. It sits beside the Claude reviewer, never in its place. phaseproof calls it itself, so its reply never passes through the agent being reviewed.

Whether a second model family finds more bugs is not settled. One 2026 study found a top cross-model reviewer no better on average than the same model in a fresh session, though each caught errors the other missed. Another found Claude's review helped Codex's drafts while Codex's review hurt Claude's. So it is a second opinion, advisory unless you mark it required.

### 1. Name it in the roles

`doc-reviewer` and `code-reviewer` take a list. The first entry is the tool's own reviewer, and the others come after it. A list with one entry is the same as the entry alone.

```json
{
  "roles": {
    "doc-reviewer": [
      { "model": "opus", "effort": "high" },
      { "provider": "claude", "model": "haiku", "required": true }
    ]
  }
}
```

This example uses Claude as the outside reviewer so that it can run without another account. A local model looks the same, with `"provider": "ollama"` and its model name. On a plan without Opus, set the first reviewer to Sonnet and add a required outside one.

```
$ phaseproof roles
role             model   effort  source
...
doc-reviewer     opus    high    config
                 + claude haiku, required
...
```

A first entry can name a provider too (`{ "provider": "claude", "model": "opus" }`). Then the script fetches that review everywhere, the session no longer saves it, and the gate takes only the fetched file.

### 2. Allow it

The config never sends anything by itself. You run this, or `/phaseproof:allow claude` in Claude Code:

```
$ phaseproof allow claude
claude allowed (command): /Users/you/.local/bin/claude -p --model {model} --permission-mode plan --no-session-persistence
Key: none; the tool uses its own sign-in.
It runs in your project folder and can read every file in it, including files that look like secrets.
Its round count for phase 01 starts again. Undo with: phaseproof allow --remove claude
```

The settings are recorded in `.phaseproof/approvals/providers.json`, which the agent's tools cannot write. For a command, the program's full path is recorded. A provider you have not allowed, or whose settings changed since, is never called. `phaseproof providers` lists them all:

```
$ phaseproof providers
codex       command  not allowed   ready                                 codex exec --sandbox read-only ...
ollama      http     not allowed   ready                                 http://localhost:11434/v1
openai      http     not allowed   not ready: OPENAI_API_KEY is not set  https://api.openai.com/v1
...
```

### 3. Ask for the review

```
$ phaseproof review docs --outside-only
claude     FAIL  2 blockers, 23.2s, round 1/3
           - [blocker] phases/phase-01-otp/tasks.md:7 - The **Check:** line `node --test passes`
             proves nothing about expiry. I ran `node --test` on the current tree and got
             `tests 0`, `fail 0`, exit 0, so it already passes with nothing built. ...
           - [blocker] phases/phase-01-otp/scope.md:5 - The engineer cannot build this without
             asking questions. ...
```

That is a real reply to a deliberately thin plan. The whole review is saved word for word in `.phaseproof/reviews/phase-01-docs.claude.md`, with one line added at the top. `status` shows it:

```
  docs review by claude (required)  FAIL, round 1/3
```

`review code` does the same for the code. `status` and `report` show each reviewer's verdict and round.

## What is sent

The brief holds the reviewer instructions, `scope.md`, `tasks.md`, the facts bound to files and, for code, the diff since the approval plus new files that git does not ignore. A service over HTTP gets text only and is told so. A command reviewer runs in your project folder in its read-only mode, can read files and run the tests, and phaseproof compares `git status` before and after and warns if anything changed.

Files that look like secrets are left out of the brief and listed by name: `.env*`, `credentials*`, anything under `.aws/`, `.npmrc`, `.netrc`, `id_rsa*` and other `id_*` keys, and `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.crt`, `*.cer`, `*.jks`, `*.keystore`, `*.kdbx`. Binary files are left out too. A brief longer than the provider's `maxChars` is refused with its size and the three largest parts, never trimmed.

## Rounds and records

A reviewer is called again only when what it reviews has changed, and at most three times per phase and kind. After that, `review` refuses until you run `allow` again.

Each call is recorded in `.phaseproof/runs/outside-reviews.jsonl`: provider, model, a hash of the saved file and a fingerprint of what it saw. Each line carries the hash of the one before, and your allow record holds the count and last hash.

- `approve` needs a PASS from each required doc reviewer, made against the current docs, and prints every outside reviewer (name, model, where it runs, required or advisory).
- `gate` needs, for each required code reviewer, an unchanged file with a PASS made against the current code. It names the one that is missing or failing.
- An advisory FAIL is a warning with its first three blockers.
- A required reviewer that fails its third round lets `block` stop the phase.
- `approve --quick` skips the docs review, the outside one too. Code reviews still gate.

If a record in `.phaseproof/` was deleted, cut, added to or edited, `review` and `gate` refuse. Run `allow` again: it starts a fresh record and keeps the damaged file next to it.

Rewinding the whole of `.phaseproof/` puts the record and its anchor back together, so the script also keeps a count in `.git/phaseproof/outside-rounds.json`. The cap uses the larger count, and an input that either place says was asked is not asked again. So a rewind gives back neither a round nor a second answer, though an old FAIL comes back as the old FAIL. Linked worktrees share that file; a submodule keeps its own. `allow` clears both places. Without git, or with that file deleted, only the record in the project is left. Anyone who rewrites the chain and its anchor together can fake a record.

## What outside review cannot do

- A command reviewer is an agent in your project folder. It can read every file there, secrets included, and its read-only mode is that tool's own flag.
- It is not proof against an agent set on faking a review. It could answer on a local model's port with its own server, or swap the program behind a recorded path.
- Keys are read from the environment and never written to a file or printed. But environment variables are visible to every command the agent runs, and phaseproof cannot hide them.
- The protection of the review files, `providers.json` and the record matches command text. A shell command that reaches them without naming them is not caught, which is why the gate also checks hashes and the chain.
- A small local model may ignore the output format. A reply with no `VERDICT:` line is saved as "no verdict", and the gate does not pass it.
- Ollama and LM Studio cut a brief longer than the model's context without saying so. Their built-in `maxChars` is low for that reason; raise it for a model with a longer context.
- A provider outage holds the gate when that reviewer is required. Make it advisory and approve again if you have to go on.

The rules for who may run `approve`, `allow`, `install` and `uninstall` are in [what the gate cannot stop](what-the-gate-cannot-stop.md#owner-only-commands).
