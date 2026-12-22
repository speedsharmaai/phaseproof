# 0008 - What 1.0 promises

**Status:** Accepted · 2026-12-22

**Applies to:** .claude-plugin/plugin.json, package.json, CHANGELOG.md, templates/

## Context

Calling a release 1.0 tells users the ground has stopped moving. phaseproof writes files into other people's repositories and reads lines from their planning docs, so a careless change can close code on a team mid-phase or make an old approval unreadable.

By 1.0 there are more formats than before: roles and providers in the config, scenario files, `sim.json`, the proof record.

The formats added on the road to 1.0 will have had only a few weeks of real use.

## Decision

From 1.0.0 these keep working through every 1.x release, or a release that changes one ships a migration and says so at the top of its changelog entry:

- the keys in `.phaseproof/config.json`;
- the lines phaseproof reads from scope.md and tasks.md;
- the records under `.phaseproof/` that are committed: approvals, gates, reviews, the review history;
- the names and arguments of the commands and skills;
- the default model for each role. A newer model is offered as a preset the owner chooses, not by changing what an existing project gets.

These are marked "may still change in 1.x" in the reference pages, because they are new: the scenario step kinds, `sim.json`, the proof report's layout, and every host adapter that is not tested on a live install.

An approval made by an older 1.x version stays valid after an upgrade. The one exception is a release that has to change a role's default, for example because a model is withdrawn: projects that signed a `roles` section then need a new approval, and that release says so first in its changelog entry.

## Consequences

- Users can upgrade inside 1.x without re-approving a phase.
- New ideas for the config or scope lines have to be additions.
- The simulation formats get room to improve from real use before they are frozen, likely at 1.1 or 1.2.
- The reference pages need a stability mark on each format, and a test that the mark exists.

## Alternatives considered

- **Freeze everything at 1.0**: a cleaner promise, made about formats nobody outside the project has used yet.
- **Stay on 0.x until the simulation has users**: honest, but the gate itself has been stable since 0.5, and 0.x tells people not to rely on it.
- **Promise nothing**: then 1.0 is only a number.
