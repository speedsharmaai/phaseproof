# Contributing

Thanks for helping. phaseproof is small on purpose, so the bar for new behaviour is "it keeps a phase honest".

## Set up and build

The source is in `src/`. The files under `scripts/` and `bin/` are built from it and committed, because a plugin is installed without a build. Never edit or merge them by hand: rebuild.

You need Node 22.18 or newer to build. The shipped files still run on Node 20.

```sh
cd tooling && pnpm install --frozen-lockfile --ignore-scripts && cd ..
npm test            # builds, then runs the tests
node tooling/build.ts   # build only; commit what it changes under scripts/ and bin/
```

| Check | Command |
|---|---|
| Types, lint, format | `pnpm --dir tooling run types`, then `lint` and `format:check` |
| Does a test notice a broken gate? | `node tooling/planted-bugs.ts` breaks a copy of the source in twelve places |
| Coverage against the floor | `npm run coverage` |
| The tests on an older Node | build with a newer one, then `npm run test:built` |

`docs/code-rules.md` says how TypeScript here is written, in the source and in the tests. Each folder in `src/` is one part, and its `index.ts` is what the others may use.

## Before you open a PR

- Open an issue first for anything bigger than a fix, so we agree on the shape before you write it.
- Run the tests: `npm test`. Every change to `src/` ships with a test in `tests/`; a bug fix starts with a failing one. CI fails when the built files do not match the source.
- Run `claude plugin validate . --strict` if you touched the manifest, skills, agents or hooks.
- No runtime dependencies. The hook and the gate script stay plain Node.

## Pull requests

- One change per PR. `main` is protected: PRs are squash-merged and need green CI.
- The PR title becomes the commit, in conventional form: `fix: ...`, `feat: ...`, `docs: ...`. Lowercase, no full stop, under 72 characters.
- Commits must be signed.
- Describe what changed, why, and how you tested it. The template has the three headings.

## Reporting security issues

Don't open a public issue. See [SECURITY.md](SECURITY.md).

By contributing you agree your work is released under the [MIT license](LICENSE) and you follow the [code of conduct](CODE_OF_CONDUCT.md).
