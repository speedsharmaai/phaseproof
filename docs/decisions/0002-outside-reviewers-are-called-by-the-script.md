# 0002 - Outside reviewers are called by the script

**Status:** Proposed · 2026-12-12

**Applies to:** src/phase/providers/, src/phase/io/providers/, src/reviews/brief.ts, src/reviews/io/brief.ts, src/gate/, PRIVACY.md

## Context

The owner wants a reviewer to be able to come from another company: OpenAI, DeepSeek, a local model.

Two things make this different from the Claude reviewer.

First, something has to call the other model. If the building agent makes that call and saves the answer, the agent stands between the reviewer and the record.

Second, phaseproof's own code has never made a network request. Its privacy page, its README and its directory listing all say so.

The research on whether a different model family reviews better is mixed. A 2026 study found a top cross-model reviewer no better on average than the same model in a fresh session, though each caught errors the other missed. Another found review by Claude raised the pass rate of Codex's drafts, while review by Codex lowered Claude's.

## Decision

The phaseproof script builds the brief, calls the outside reviewer, and writes the reply to a review file that the agent cannot write or edit.

Reviewers that only read can be any provider. Roles that write code run in the tool the owner is using.

An outside reviewer is off until the owner allows its provider with an owner-only command (decision 0007). Being in the config is not enough, because the agent can edit the config. The reviewers are also signed at approval, and `approve` prints each one.

In phase 02 the tool's own reviewer always runs first and outside reviewers are added beside it. From phase 03 the first review can itself be fetched by the script through a provider, which is how a review happens at all on a tool that is not Claude Code. The file it produces has the same name and records either way.

The script counts review rounds and records a hash of each review it saves, and the gate checks both.

Outside reviewers are advisory unless the owner marks one required.

Keys are read from the environment and never written down.

## Consequences

- A review the script fetched is harder to alter by accident than one the session relays, because the agent never handles its text. It is not proof against an agent that sets out to fake one, for example by answering on a local model's port. The limits page says so.
- "Makes no network requests" becomes "makes none unless you configure an outside reviewer". The privacy page, README and directory listing change in the same release.
- HTTP reviewers see text only and cannot run tests. Command-line reviewers can. The brief tells each one which it is.
- phaseproof makes no claim that a second model family finds more bugs. The docs say what the research says.
- A provider outage can hold a gate when that reviewer is required. The gate's message names the reviewer, and the owner can make it advisory and approve again.

## Alternatives considered

- **Let the agent call the other model through an MCP server or a plugin**: works today with existing tools, but the review passes through the agent being reviewed.
- **Use each vendor's SDK**: better errors, but each one is a dependency, and phaseproof has none.
- **Always require every configured reviewer**: simpler rule, but the evidence does not support giving a second model a veto by default.
