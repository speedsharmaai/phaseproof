# 0010 - TypeScript source, with the built files committed

**Status:** Proposed · 2026-12-22

**Applies to:** src/, tooling/, scripts/, bin/, tests/

## Context

The owner wants phaseproof's code in TypeScript, in small files, under strict rules.

Three facts limit how.

Claude Code installs a plugin by copying the repository. It runs no build and no install script. Whatever `hooks/hooks.json` names has to run as it is.

Node can run TypeScript directly, but not everywhere we need it. It works without a flag from 22.18 and 23.6. phaseproof supports Node 20. And Node refuses `.ts` files under `node_modules`, which is where `npx` puts us. We tried it on Node 22.23: `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`.

The hook runs before every write and every shell command. It takes about 47 ms today, of which 30 ms is Node starting. Loading 100 small files instead of 21 took about 5 ms more in our measurement, and 300 took about 20 ms more.

There is also a promise to keep. phaseproof says it has no dependencies, and that is part of why people trust a hook from a stranger. ADR 0009 kept a lockfile out of the root for the same reason.

## Decision

The source is TypeScript in `src/`. A bundler turns it into one JavaScript file per entry point, at the paths that exist today: `scripts/hook.mjs`, `scripts/post.mjs`, `scripts/stop.mjs`, `scripts/session.mjs`, `scripts/phaseproof.mjs`, `scripts/lib/run-check.mjs` and `bin/phaseproof.mjs`.

Those files are committed. They are not minified, and each opens with a line that names its source and the command that builds it (below the `#!` line in `bin/`).

CI builds them again on Linux and fails when the result differs from the commit.

The compiler, linter, formatter and bundler live in `tooling/`, a package of its own with its own lockfile, installed with pnpm and install scripts off. The root `package.json` gets no dependencies of any kind, and no script named `build`, `prepare`, `prepack` or `install`.

The source uses only TypeScript that disappears when types are removed: no `enum`, no `namespace`, no parameter properties. If plugins can one day run `.ts` files directly, the build step can go and the source stays.

## Consequences

- Hooks, skills, installs in other tools and `npx github:speedsharmaai/phaseproof` need no change.
- Splitting code into small files costs the user nothing, because one file is loaded.
- Someone auditing the hook reads one plain file from top to bottom, or the source it names.
- A change to `src/` without a build fails CI. Contributors will hit this once each.
- Two pull requests that touch the same code will conflict in the built file. The answer is to rebuild, never to merge it by hand.
- Diffs are longer. The built files are marked as generated so GitHub folds them. phaseproof still counts them in a phase's budget, since it has no way to leave them out.
- Code shared by two entry points appears in both built files. An entry file therefore never imports another one: both would start. `scripts/phaseproof.mjs` and `bin/phaseproof.mjs` each call the same `main`, which lives in a file that starts nothing.

## Alternatives considered

- **Ship the TypeScript and let Node run it**: no build at all, and it fails on Node 20 and through `npx`.
- **Keep JavaScript and put types in comments**: no build, and the compiler checks most of it. The owner asked for TypeScript, and types in comments are harder to read than the code they describe.
- **Compile each file to its own JavaScript file**: the output mirrors the source, but the many small files are then loaded one by one on every call.
- **Build in CI and publish a separate branch or an npm package**: keeps built files out of the pull requests, but the install address changes for everyone who has it today.
- **Dev dependencies in the root**: one package file fewer. We tested it with npm 10.9: with dev dependencies and a script named `build` or `prepare` in the root, `npx` from git downloads them on the user's machine. Without such a script it does not. One innocent script name should not be able to do that.
