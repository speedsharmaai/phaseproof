# The phaseproof website

The docs site at <https://speedsharmaai.github.io/phaseproof/>, built with VitePress.

Pages are edited in `docs/` and in `CHANGELOG.md`, never here. `scripts/sync-docs.mjs` copies them into this folder before each build, and the copies are not in git. Only the home page, `index.md`, is written here.

Each page under `docs/guide/` and `docs/reference/` starts with a `title`, a `description` of at most 160 characters and an `order`, which sets its place in the sidebar.

## Commands

Run them in this folder, with the pnpm version `package.json` pins (`corepack enable`).

| Command | What it does |
|---|---|
| `pnpm install --frozen-lockfile --ignore-scripts` | Installs the site's packages |
| `pnpm dev` | Copies the docs, then serves the site while you edit. Run `pnpm sync` to copy again |
| `pnpm build` | Copies the docs and builds into `.vitepress/dist/`. A dead link fails it |
| `pnpm preview` | Serves what was built, at `/phaseproof/` |
| `node --test tests/built.test.mjs` | Checks the built pages |

The copy script has its test with the plugin's tests, in `tests/website-sync.test.mjs`.
