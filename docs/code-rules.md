# Code rules

How phaseproof's own code is written. The rules hold for everything in `src/`. Tests follow the rules on values, types, names and comments. The rules on edges and on size are for `src/` only: a test touches the disk by design, and a long list of cases is easy to read.

Most rules are checked by a machine, and the last column names which one. "Review" means a person or the code reviewer has to look. There are no exceptions inside the source: comments that switch the linter off are ignored. If a rule is wrong, change it in `tooling/eslint.config.ts` and here, in one pull request, and say why.

## Values

| Rule | Why | Checked by |
|---|---|---|
| `const` only. No `let`, no `var` | A name means one thing from the line it appears on | Lint |
| No assignment after creation: no `x.count = 1`, no `count++`, no `+=` | Otherwise a `const` object becomes a `let` with extra steps | Lint. Entry files may set `process.exitCode` |
| No `Object.assign` onto an object that is already there. Where someone else holds it while it changes, a total or the latest of something is carried from one call to the next, or its keys come from a file, use `setField` | It is the same assignment, and a misspelled key or a wrong type passes the compiler | Lint. A new object and an error's constructor may be filled |
| A function may fill a list, `Map` or `Set` that it created itself, and return it. It never changes one it was given | Copying a list on every step is slow; changing the caller's list is a surprise | Lint for parameters, review for the rest |
| No changing state at the top of a module. What changes is created by a function and passed on | Tests cannot affect each other through it | Review |

```ts
// no
let total = 0;
for (const file of files) total += file.lines;

// yes
const total = files.reduce((sum, file) => sum + file.lines, 0);
```

Use `map`, `filter`, `find` and `flatMap` when they say what you mean. A plain `for (const item of items)` is fine when each step has an effect or stops early. If a `reduce` needs a comment, write a named function instead.

Text scanners are the hard case. Do not walk a string by index. Cut it into tokens with one regular expression and `matchAll`, then write small functions over the list of tokens. Do not use recursion over the characters or lines of a file: JavaScript has a limited stack, and people have long files. Recursion is only for things with a limited depth: one we set, such as links followed at most 40 times, or one the disk sets, such as the folders above a file that is there. The depth of a path, a document or JSON that someone else wrote is not ours to limit: a path in `scope.md` can have any number of parts, so the folders above it are walked as a list. A hook that runs out of stack lets the write through.

## Types

| Rule | Why | Checked by |
|---|---|---|
| Strict TypeScript, plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `noPropertyAccessFromIndexSignature` | `list[0]` can be missing, and the compiler should say so | Compiler |
| No `any`, no `!`, no `as Something`. `as const` and `satisfies` are fine | A cast is a promise nobody checks | Lint |
| No `enum`, no `namespace`. Use a constant object and take the type from it | They create code at run time; an object is plain JavaScript | Compiler (`erasableSyntaxOnly`) |
| Fixed sets of words live in one object, not as strings across files | Today `'failed'` and `'FAIL'` are typed by hand in many places | Review |
| A thing with several states is a union with a `kind` or `state` field, never a row of optional fields | Impossible states cannot be written down | Review |
| A `switch` over a union handles every case | Adding a state shows every place that has to know | Lint |
| Parameters and results are `readonly` | The caller can rely on its own data | Review |
| Exported functions state their result type | The type is the contract, and it should not change by accident | Lint |

```ts
export const CHECK_STATE = { passed: 'passed', failed: 'failed', stale: 'stale' } as const;
export type CheckState = (typeof CHECK_STATE)[keyof typeof CHECK_STATE];

type ProofLine =
  | { readonly state: 'missing' }
  | { readonly state: 'failed'; readonly cases: readonly string[] }
  | { readonly state: 'passed'; readonly commit: string };
```

## Edges

The outside world is files, git, Docker, the network, the environment, the clock and random numbers.

| Rule | Why | Checked by |
|---|---|---|
| Only files in an `io/` folder, and the entry files, touch the outside world. Everything else takes values and returns values | The logic can be tested without a disk | Lint. Elsewhere only `node:path`, `node:url`, `node:util`, `node:zlib` and hashing from `node:crypto` may be imported, and `process`, `Date.now`, `new Date()`, `Math.random` and random ids are refused |
| Data from outside is read by a parser once, where it enters. It arrives as `unknown` and leaves as a type | Nothing further in has to check again | Lint for `JSON.parse`, which only `src/kernel/json.ts` calls, review for the rest |
| A parser accepts what older versions wrote. Unknown keys are kept, not refused | ADR 0008 promises that old approvals stay valid | Tests with old records |

## Errors

| Rule | Why | Checked by |
|---|---|---|
| A failure we expect is a returned value: `{ ok: false, reason }`. A failure we do not expect is thrown | The type tells the caller what can go wrong | Review |
| Every `catch` names its error and does something with it | Today 131 places drop it, and no reader can tell which ones are on purpose | Lint |
| Where letting it pass is the point, the function's name says so: `readOrDefault`, `allowWhenBroken` | The hook must never stop someone's work because phaseproof broke | Review |
| When an error is passed on, the first one goes along as `cause` | The real reason survives | Lint |
| `class` only for an error type | Everything else here is data and functions | Lint |
| Every promise is awaited or returned | An unwatched failure ends the process with no message | Lint |
| `process.exit` only in `src/entries/` | It cuts off output that is still being written | Lint |

## Files and folders

```
src/
  entries/   one file per shipped script. Reads input, calls one function, writes the answer
  cli/       one file per command
  closing/   may this phase be approved, and may it close
  hosts/     how each tool words its hook calls
  install/   setting phaseproof up in other tools, and doctor
  proof/     the report
  sim/       environment, scenarios, compare, browser, and finding the project's secrets
  unnoticed/ the parts of a change, and which of them no test would miss
  affected/  the unchanged files that use what was changed
  reviews/   briefs, verdicts, outside reviewers, history
  stack/     the stack map
  gate/      may this write happen, and what changed since approval
  phase/     scope, approval, config, roles, providers, and where phaseproof's own files are
  kernel/    small things with no knowledge of phaseproof: results, paths, text, git, processes
```

| Rule | Why | Checked by |
|---|---|---|
| A folder may import only from folders below it in this list, and only through their `index.ts` | You can read the project from the bottom up | Graph check |
| A folder's public files are `index.ts`, for what takes values, and `io/index.ts`, for what touches the outside world. Only a file in `io/` or an entry file imports from `io/` | A file that looks pure is pure | Graph check |
| No import cycles | Two files in a cycle are one file in two places | Graph check |
| At most 200 lines in a file, 40 in a function, complexity 8, 3 levels deep, 3 parameters | When something passes the limit, ask what second job it has. Data tables are exempt | Lint |
| No `utils`, `helpers`, `common` or `misc` | A name that fits everything helps nobody find anything | Graph check |
| Named exports only | One name for one thing, everywhere | Lint |
| No file extensions in relative imports, except in files Node runs directly | The owner's rule for every project | Lint |
| Copy something twice before sharing it. The third time, share it | The wrong shared function costs more than a repeated one | Review |

Splitting has a limit too. If you have to open four files to follow one thought, they belonged together.

## Names and comments

Whole words: `approvedScope`, not `apprScp`. A yes-or-no value starts with `is`, `has` or `can`. A function's name is a verb. Units go in the name: `timeoutMs`.

A comment says why, or warns about something the code cannot show. It never repeats the code.

Lines are at most 100 characters. The formatter decides everything else about layout, and nobody discusses it in a review.

## Tests

- A function and its test arrive in the same pull request.
- Test what comes out, not how it was worked out. If a test breaks when nothing visible changed, the test is wrong.
- A bug fix starts with a test that fails.
- No test waits for a fixed time or measures one. Pass the clock in.
- Files, git and processes are real, in a temporary folder. Docker is faked, except in the tests that are about Docker.
- Coverage of lines and branches never goes below the numbers in `tooling/coverage.json`, checked in CI.
- A test for the gate or for redaction has to be able to fail. `tooling/planted-bugs.ts` breaks the code on purpose in a dozen places and checks that a test notices each one.

## Where these come from

The owner's own rules: `const` only, no `enum`, constant objects, small files, TypeScript, no import extensions, few comments, tests from the first day.

From others: the TypeScript handbook on constant objects instead of enums; "Parse, don't validate" by Alexis King; "The Wrong Abstraction" by Sandi Metz; Google's guides on small changes and on TypeScript style. The size limits and the total ban on `let` have no measurement behind them. They are choices.
