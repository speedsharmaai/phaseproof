# Phase 16 screens

Drawn in `phaseproof.pen`, pages "Website docs" and "Website docs dark".

| Screen | Widths | Themes |
|---|---|---|
| The seven guide pages | 1440, 390 | light, and dark for "Start a project" and "Models and reviewers" |
| The eight reference pages | 1440, 390 | light, and dark for "Commands" and "config.json" |
| Changelog | 1440, 390 | light |
| Page menu open | 390 | light |
| Outline open | 390 | light |
| Top menu open | 390 | light |
| Search open, with results | 1440, 390 | light |
| Search, nothing found | 1440 | light |

## What a reviewer should check

- The first line under a title is larger and muted. No other paragraph is.
- Code keeps its line breaks on a laptop and wraps on a phone. The copy button never covers code.
- On a phone, a table row reads top to bottom: the first value in bold, then each value under its column's name. A table with two columns has no names, because the second value explains itself.
- Outline and sidebar entries are never cut.
- The page's own words are complete. Nothing is hidden on a phone except the outline, which is in the bar.

## Files

In `docs/design/exports/website-docs/`, named `<page>-<width>-<theme>.png`. Every page has `1440-light` and `390-light`; the four drawn in dark also have `1440-dark` and `390-dark`.

| Page | Dark too |
|---|---|
| `start-a-project` | yes |
| `adopt-an-existing-project` | no |
| `models-and-reviewers` | yes |
| `other-tools` | no |
| `simulate-a-system` | no |
| `read-a-proof-report` | no |
| `what-the-gate-cannot-stop` | no |
| `commands` | yes |
| `config` | yes |
| `scope-lines` | no |
| `scenarios` | no |
| `files` | no |
| `hosts` | no |
| `bound-facts` | no |
| `what-it-runs-and-sends` | no |
| `changelog` | no |

States: `state-outline-390`, `state-page-menu-390`, `state-search-1440`, `state-search-390`, `state-search-empty-1440`, `state-top-menu-390`.
