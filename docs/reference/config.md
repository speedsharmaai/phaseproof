---
title: config.json
description: "The settings of one project: check commands, roles, reviewers, providers and default models."
order: 2
---

# config.json

Settings for one project live in `.phaseproof/config.json`. `init` writes it, and you edit it by hand or with `phaseproof roles`.

```json
{
  "checks": ["node --test"],
  "docPaths": ["docs/", "phases/", "design/"],
  "roles": { "code-reviewer": { "model": "fable", "effort": "high" } }
}
```

Changing `checks`, `docPaths` or `roles` after you approved a phase closes code until you approve again. The file is not consent: anything that sends data out needs an owner-only command as well.

## Keys

Stability: stable in 1.x.

| Key | What it is |
|---|---|
| `checks` | Commands the gate runs itself, through your shell, such as tests, typecheck and lint |
| `docPaths` | Folders the agent may write while code is closed. Default `docs/`, `phases/`, `design/`. Markdown files are always writable |
| `roles` | Model and effort per agent, and any extra reviewers |
| `providers` | Settings for outside reviewers, on top of the built-in ones |

The roles are `researcher`, `explorer`, `builder`, `doc-reviewer`, `design-reviewer`, `code-reviewer` and `ship-verifier`. A role you leave out keeps its default.

## Reviewer entries

Stability: stable in 1.x.

A role is one object. `doc-reviewer` and `code-reviewer` can also be a list, where the first entry is the tool's own reviewer and the rest are outside reviewers.

| Key | What it is |
|---|---|
| `model` | For a Claude role: `haiku`, `sonnet`, `opus` or `fable`. For a provider: the model name that provider uses |
| `effort` | `low`, `medium`, `high`, `xhigh` or `max` |
| `provider` | Who runs it. Needed for outside reviewers. On the first entry, it makes the script fetch that review |
| `required` | `true` if the gate needs this outside reviewer's PASS. Without it the reviewer is advisory |

## Provider settings

Stability: stable in 1.x.

Built in: `codex`, `ollama`, `lmstudio`, `openai`, `deepseek`, `gemini`, `openrouter`, `groq`, `claude`. Each is a few lines you can copy and change. They carry no model name and no price.

| Key | What it is |
|---|---|
| `kind` | `http` or `command` |
| `baseUrl` | HTTP only. An `http` or `https` address with no user name or password in it |
| `keyEnv` | HTTP only. The name of the environment variable that holds the key, or `null` for a local server |
| `headers` | HTTP only, optional. Extra text headers |
| `command` | Command only. A list of arguments with `{model}`, `{out}` and `{prompt}` placeholders |
| `input` | Command only. `stdin` or `arg` |
| `maxChars` | The longest brief this provider takes. A longer one is refused, never trimmed |
| `timeoutMs` | How long to wait for a reply, in milliseconds |

## Default models

Stability: stable in 1.x. A newer model is offered as a preset you choose, not by changing what your project gets.

| Agent | Model | Effort | Job |
|---|---|---|---|
| `researcher` | `haiku` | `medium` | web lookups with sources |
| `explorer` | `haiku` | `medium` | read-only map of the code |
| `builder` | `sonnet` | `medium` | code and tests for one phase |
| `doc-reviewer` | `opus` | `high` | scope and tasks |
| `design-reviewer` | `opus` | `high` | screen exports against screens.md |
| `code-reviewer` | `opus` | `high` | the diff against the phase, runs the checks |
| `ship-verifier` | `sonnet` | `medium` | dry run, boot, health and live checks |

The presets are `default` (this table), `lean` (every role on Sonnet or below, for a plan without Opus) and `max` (builds on Opus, reviews on Fable).
