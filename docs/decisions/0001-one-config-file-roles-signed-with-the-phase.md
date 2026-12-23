# 0001 - One config file, and roles are signed with the phase

**Status:** Proposed · 2026-12-12

**Applies to:** src/phase/roles/, src/phase/io/roles/, src/phase/providers/, src/phase/io/providers/, src/phase/

## Context

Until 0.9 the model for each agent was fixed in the plugin's agent files. Changing one meant copying a file into the user's home folder. The owner wants one JSON file where everything is written down: which AI builds, which AIs review, and how to reach them.

phaseproof already has `.phaseproof/config.json`. It holds the check commands and the doc paths, and both are hashed into the owner's approval, so changing them after approval closes code.

The config file is writable by the agent while a phase is being planned. If the roles lived there unsigned, an agent could move the reviewer to the weakest model and nothing would notice.

## Decision

Roles and providers go into `.phaseproof/config.json`, next to the checks.

They are stored and hashed in the approval, printed by `approve`, and a change after approval closes code until the owner approves again.

Once a phase is approved, the hook reads each role from the approval, not from the config. The first build read the config at every agent start, and its code review showed the hole: change the reviewer in the config, run the review on the weaker model, change it back, pass the gate. A hash can tell that something changed; only the stored table can say what was signed.

The reviews that happen before a signature (docs and design) read the config, because there is nothing signed yet for them to read. Which model made them is recorded and shown at approval, and is not enforced until the script fetches reviews itself (decision 0002).

They are added to the hash only when the config has them, so approvals made by earlier versions stay valid.

## Consequences

- There is one file to read to know how a project is set up, and it is in git with the code.
- The owner sees the models and reviewers in the approval message, at the moment they sign.
- Switching the reviewer mid-phase costs a re-approval. That is intended: it is the same rule as changing the test command.
- A team shares one set of roles through the repo. Someone whose plan lacks a model has to change the file and get the phase approved again, or the project uses the lean preset.

## Alternatives considered

- **A separate `phaseproof.json` at the project root**: easier to spot, but two config files with two sets of rules about who may change them and when.
- **Roles in each person's home folder**: lets every developer pick their own models, but then the reviewer that checked a phase is not recorded anywhere the team can see, and the approval cannot cover it.
- **Keep models in the agent files only**: no enforcement possible, and nothing for tools other than Claude Code to read.
