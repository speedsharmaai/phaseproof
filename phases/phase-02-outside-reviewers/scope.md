# Phase 02 - outside reviewers

**Goal:** A second reviewer can be an AI from another company. The owner allows it once, phaseproof sends it the plan and the diff itself, and the gate counts its verdict.

**Done when:** In a test project where the owner has allowed a local Ollama model as a required second code reviewer, `phaseproof review code` writes that model's review to `.phaseproof/reviews/`, the gate refuses while that review says FAIL and passes when both reviews say PASS; a provider that Claude added to the config without the owner's allow is never called (0 requests reach a local test server); the same flow works with the Codex CLI as the reviewer on this machine; and with no provider allowed, phaseproof makes 0 network requests, as it does today.

## Who this is for

Two people. The owner who wants a second pair of eyes from a different model family on a risky phase. And the owner who does not have Claude's top models on their plan but does have a DeepSeek or OpenAI key, or a model running locally, and wants a strong second reviewer next to a cheaper Claude one.

## In scope

| Item | Notes |
|---|---|
| `providers` in `.phaseproof/config.json` | Named ways to reach a model. Two kinds: a command-line tool on this machine, or an HTTP endpoint that speaks the OpenAI chat format |
| Built-in provider entries | `codex`, `ollama`, `openai`, `deepseek`, `gemini`, `openrouter`, `groq`, `lmstudio`. Each is a few lines the owner can copy and change |
| `phaseproof allow <provider>` | Owner-only. Shows where the provider points and what it will be able to see, then records its settings in a file the agent cannot write. For a command-line tool it also records the full path of the program, and that path is the one that gets run. Nothing is ever sent to a provider that is not allowed, or whose settings changed since it was allowed |
| What the owner is told | For an HTTP provider: "will receive the phase docs and the diff, without files that look like secrets". For a command-line tool: "runs in your project folder and can read every file in it" |
| Reviewers are added, not swapped | `code-reviewer` and `doc-reviewer` take a list. The first entry is always the reviewer of the tool the owner is in (Claude, in Claude Code). Outside reviewers come after it |
| Required or advisory | Each outside reviewer is `required` (the gate needs its PASS) or advisory (its report is saved and shown, and does not block). Advisory is the default |
| `phaseproof review docs` and `phaseproof review code` | The script builds the brief, calls each allowed outside reviewer, and saves each reply word for word |
| What is sent | The same brief the Claude reviewer gets: the reviewer's instructions, scope.md, tasks.md, the bound facts, and for a code review the diff since the approval's base |
| Command-line reviewers | Run in the project folder in read-only mode, so they can read files and run the tests like the Claude reviewer does |
| HTTP reviewers | Get the documents and the diff as text. They cannot run anything, and their brief says so |
| Keys | Read from the environment variable the provider entry names. Never written to any file, never printed |
| The script counts the rounds | A reviewer is called again only when what it reviews has changed since its last call, and at most three times per phase and kind (the first review and two fix rounds). After that `review` refuses until the owner runs `allow` for that provider again, which resets its count for the current phase |
| The script records what it wrote | For each outside review: a hash of the saved file and the code it was made against. The gate checks both, so an edited or stale review is refused |
| Outside reviews are script-only files | Claude's file tools are refused on them, the same as gate records |
| `approve` | Needs the usual docs review, plus a PASS from every required outside doc reviewer made against the current docs. Prints each outside reviewer: name, model, where it runs, required or advisory |
| Gate | Needs the usual code review, plus a PASS from every required outside code reviewer made against the current code. Names the reviewer that is missing or failing |
| `report` and `status` | Show each reviewer's verdict per phase |
| PRIVACY.md and README | In the same release: phaseproof's code now makes network requests when, and only when, the owner has allowed a provider. What is sent and to whom |

## Out of scope

- Replacing the first reviewer. In this phase the tool's own reviewer always runs. An owner without Opus sets that reviewer to Sonnet in the roles and adds a required outside reviewer beside it.
- An outside AI as the builder inside Claude Code. Roles that write code run in the tool the owner is sitting in; phase 03 is how another AI builds.
- A design reviewer from outside. It needs images, and the providers differ too much on that.
- Merging several reviews into one verdict with a model. Each review stands on its own and the gate applies a simple rule.
- OpenAI's Responses API. A review is plain text in and plain text out, which the chat format still serves on every provider listed.

**Removes tests:** none

**Locked tests:** tests/providers.test.mjs, tests/outside-review.test.mjs, tests/owner-only.test.mjs

**Gate runs:** node --test tests/providers.test.mjs tests/outside-review.test.mjs tests/owner-only.test.mjs

**Budget:** 2,600 lines, 14 files (code and tests together, as phaseproof counts them; re-set from the first guess after phase 01, whose tests came out more than twice the size of its code)

## Decisions

- The script calls the outside reviewer, not Claude. A review that Claude fetched and saved is a review Claude could have edited. See `docs/decisions/0002-outside-reviewers-are-called-by-the-script.md`.
- The config alone never causes a request. Claude can edit the config while a phase is being planned, so "it is in the config" does not mean the owner chose it. Only `allow`, which Claude cannot run, opens a provider. See `docs/decisions/0007-owner-only-actions-on-every-host.md`.
- This phase builds the single list of owner-only actions and keeps 0.10's shell rule for the script path, now for `allow` too. The rule for the short name and for package runners is built in phase 03, with the command. `approve` moves onto that list unchanged in behaviour; phases 03, 04 and 09 add to it.
- phaseproof does not claim a different model family finds more bugs. The research found so far is mixed: one 2026 study found a top cross-model reviewer no better on average than the same model in a fresh session, though the two caught partly different errors; another found review by Claude helped Codex's drafts while review by Codex hurt Claude's. So an outside reviewer is a second opinion, advisory unless the owner says otherwise.
- No SDKs. One `fetch` call covers every HTTP provider, because they all accept the same chat format. Command-line providers are an argument list with placeholders.
- A diff too large for the reviewer's context is refused with its size and the limit, never trimmed. A reviewer that saw half a diff and said PASS is worse than no reviewer.
- Files that look like secrets (`.env*`, key and certificate files) are left out of the brief, and the brief lists the names that were left out. That protects what is sent to an HTTP reviewer. A command-line reviewer runs in the project folder and can open any file there; `allow` tells the owner so in those words.
- An outside review is harder to alter by accident than a relayed one, because the agent never handles its text. It is not proof against an agent that sets out to fake one: it could put its own server on a local model's port, or swap the program behind a recorded path. phaseproof stops drift, not intent, and the limits page lists these by name.
- The file-name protection on outside reviews is a text match, like the one on gate records, so it can be dodged on purpose. That is why the gate does not rely on it: it compares each review file with the hash the script recorded when it wrote the file.
