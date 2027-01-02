# Phase 18 progress

## Is it worth building?

The trial of section 1 ran before the approval, outside this repository. The owner asked for that order on 2027-01-02, after the sixth review of the plan: if the idea fails, no more work goes into the plan.

**The projects, named before the first run:** cheerio, jotai and immer (Vitest), react-hook-form and dayjs (Jest), marked and nodemailer (`node --test`). Each is one package, in JavaScript or TypeScript.

**The commits, picked by rule:** the newest on the default branch that touch both source and tests, without merges. Ten whose message names a coding agent and ten others, taken in turns over the projects in this order: cheerio, react-hook-form, marked, jotai, nodemailer, immer, dayjs. No dayjs commit names an agent.

**The three numbers**

| | Limit | Result | |
|---|---|---|---|
| Commits by agents with an unnoticed change worth a question | at least 3 of 10 | 0 of 10 by the builder's reading. Four had unnoticed parts, all of them clean-ups or speed | Not met |
| Parts that are inconclusive | at most 30% | 26.9% (18 of 67) with a test command that checks no types. 47% (47 of 100) with the first commands | Met only with the right `--test` |
| Median time of a commit | at most 5 minutes | 38 seconds, and 42 with the first commands. The longest took 6 minutes 22 seconds | Met |

**Every unnoticed part**

| Commit | By | Part | If it were lost |
|---|---|---|---|
| cheerio 2dd241af4 | agent | src/api/traversing.ts:1121, 1125 | Nothing. The same lookup, written in another way |
| cheerio 2a597941b | agent | src/load.ts:163 | `first()`, `last()` and `eq()` are slower. The result is the same |
| immer 7372e9ecf | agent | src/core/current.ts:71 | Nothing. It resets a flag that nothing sets any more |
| jotai d3a7046f3 | agent | src/vanilla/internals.ts:1107, 1110, 1112 | Unmounting is slower. The test that came with the commit passes without it |
| immer 1d7a9ad7e | other | src/plugins/patches.ts:440, 444, 463 | Checked for line 440 by running it: in strict mode, an object inside an array of a patch loses its non-enumerable properties |
| marked a79e877d4 | other | src/Tokenizer.ts:1671 | Checked by running it: `*a **bb**a*****b** c*` loses its outer emphasis. Rare: 15 of 2.9 million random inputs |
| jotai bb53a45d6 | other | src/react/continuablePromise.ts:34 | Not checked. A promise that was rejected can be followed again. The same line for a fulfilled one is tested |
| nodemailer a8710358e | other | src/dkim/relaxed-body.ts:145, src/shared/line-breaks.ts:2, 45, src/shared/skip-above.ts:10, src/smtp-connection/data-stream.ts:2, 83 | Large messages use more CPU. The result is the same |
| react-hook-form 6be0d9ee8 | other | src/logic/createFormControl.ts:2765 | Nothing. It is a variable that is no longer used |

**What the trial showed that the plan does not say**

- A type checker can be part of the runner. cheerio turns on the type check of Vitest in its config, so no step of the script names it. 25 of its "noticed" parts were type errors and no failed test.
- That type check writes a file into `node_modules/vitest/dist`. Through a link it would be the project's own folder. A copy-on-write clone of `node_modules` avoids it, and took 1 to 22 seconds.
- Jest asks `watchman` for the list of files where that is installed. When it failed, Jest 22 ran no test and still exited with 0. Breaking each file on purpose caught it: "not loaded", and not "unnoticed".
- The two cases for exports that go missing, which most of the reviews of this plan were about, decided 1 of the 100 parts of the first run. Names that go missing inside one file decided 7.

**How far this goes.** All seven are well-known projects with strong tests and careful maintainers, and the rule took only commits that changed tests too. Code from an agent in a project with weaker tests may look different, and this trial does not say.

**What was changed to make the suites run:** no network, so three test files of nodemailer were left out, and only the test folders a commit touched were run, one after another. One dayjs test that fails on Node 22 in every time zone was left out. Jest ran with `--no-watchman`. The six commits of cheerio and nodemailer ran a second time without a type check, and the table below is from that run.

**Every part**

| Commit | By | Seconds | Noticed | Unnoticed | Inconclusive | Not loaded |
|---|---|---|---|---|---|---|
| cheerio 2dd241af4 | agent | 28 | 0 | 2 | 0 | 38 |
| react-hook-form 8818f12f5 | agent | 50 | 2 | 0 | 2 | 0 |
| marked 83e91bd84 | agent | 45 | 1 | 0 | 0 | 0 |
| jotai f207240d8 | agent | 48 | 2 | 0 | 0 | 0 |
| nodemailer f64937d88 | agent | 382 | 1 | 0 | 3 | 0 |
| immer 7372e9ecf | agent | 26 | 1 | 1 | 0 | 0 |
| cheerio 2a597941b | agent | 22 | 4 | 1 | 1 | 0 |
| react-hook-form 0e3bc8ce9 | agent | 37 | 1 | 0 | 0 | 0 |
| marked d82a72142 | agent | 50 | 2 | 0 | 0 | 0 |
| jotai d3a7046f3 | agent | 31 | 0 | 3 | 0 | 0 |
| cheerio 5fe7699fa | other | 23 | 2 | 0 | 3 | 0 |
| react-hook-form 6be0d9ee8 | other | 78 | 0 | 1 | 2 | 0 |
| marked a79e877d4 | other | 105 | 5 | 1 | 2 | 0 |
| jotai bb53a45d6 | other | 91 | 3 | 1 | 2 | 0 |
| nodemailer a8710358e | other | 129 | 0 | 6 | 0 | 0 |
| immer 1d7a9ad7e | other | 31 | 1 | 3 | 3 | 0 |
| dayjs dad46e6fe | other | 25 | 2 | 0 | 0 | 0 |
| cheerio b21af4924 | other | 17 | 2 | 0 | 0 | 0 |
| react-hook-form 5510d032a | other | 0 | 0 | 0 | 0 | 0 |
| marked 512524cf0 | other | 39 | 1 | 0 | 0 | 0 |

<details>
<summary>Each part with its result</summary>

- cheerio 2dd241af4
  - unnoticed: src/api/traversing.ts:1121, 1125
  - not loaded: oxfmt.config.ts:1; oxlint.config.ts:1, 11, 14; oxlint.staged.config.mjs:1; scripts/fetch-sponsors.mts:94, 176, 250, 259, 277, 345, 347, 357, 363, 371, 385, 396, 434, 442, 447, 451, 456, 458, 516, 533, 540, 648, 660, 667, 689, 729, 736, 755; src/slim.ts:6; website/src/content.config.ts:1, 3; website/src/pages/blog/rss.xml.ts:1, 3
- react-hook-form 8818f12f5
  - noticed: src/logic/createFormControl.ts:129, 178
  - inconclusive: src/logic/createFormControl.ts:3130, did not load
  - inconclusive: src/logic/createFormControl.ts:3133, did not load
- marked 83e91bd84
  - noticed: src/rules.ts:709
- jotai f207240d8
  - noticed: src/vanilla/internals.ts:804, 869
- nodemailer f64937d88
  - noticed: src/smtp-connection/index.ts:753
  - inconclusive: src/smtp-connection/index.ts:1635, did not finish
  - inconclusive: src/smtp-connection/index.ts:1639, did not finish
  - inconclusive: src/smtp-connection/index.ts:1986, did not finish
- immer 7372e9ecf
  - noticed: src/core/current.ts:36
  - unnoticed: src/core/current.ts:71
- cheerio 2a597941b
  - noticed: src/api/traversing.ts:946, 984, 1002, 1025
  - unnoticed: src/load.ts:163
  - inconclusive: src/load.ts:147, a name went missing
- react-hook-form 0e3bc8ce9
  - noticed: src/logic/createFormControl.ts:2634
- marked d82a72142
  - noticed: src/Tokenizer.ts:525, 531
- jotai d3a7046f3
  - unnoticed: src/vanilla/internals.ts:1107, 1110, 1112
- cheerio 5fe7699fa
  - noticed: src/api/forms.ts:43, 79
  - inconclusive: src/api/forms.ts:76, a name went missing
  - inconclusive: src/api/forms.ts:97, a name went missing
  - inconclusive: src/api/forms.ts:101, did not load
- react-hook-form 6be0d9ee8
  - unnoticed: src/logic/createFormControl.ts:2765
  - inconclusive: src/logic/createFormControl.ts:2984, did not finish
  - inconclusive: src/logic/createFormControl.ts:3000, did not finish
- marked a79e877d4
  - noticed: src/Tokenizer.ts:312, 1636, 1644, 1646, 1692
  - unnoticed: src/Tokenizer.ts:1671
  - inconclusive: src/Tokenizer.ts:1589, a name went missing
  - inconclusive: src/Tokenizer.ts:1623, a name went missing
- jotai bb53a45d6
  - noticed: src/react/continuablePromise.ts:28, 39; src/vanilla/internals.ts:864
  - unnoticed: src/react/continuablePromise.ts:34
  - inconclusive: src/vanilla/internals.ts:736, a name went missing
  - inconclusive: src/vanilla/internals.ts:859, a name went missing
- nodemailer a8710358e
  - unnoticed: src/dkim/relaxed-body.ts:145; src/shared/line-breaks.ts:2, 45; src/shared/skip-above.ts:10; src/smtp-connection/data-stream.ts:2, 83
- immer 1d7a9ad7e
  - noticed: src/plugins/patches.ts:382
  - unnoticed: src/plugins/patches.ts:440, 444, 463
  - inconclusive: src/plugins/patches.ts:14, did not load
  - inconclusive: src/plugins/patches.ts:437, did not load
  - inconclusive: src/plugins/patches.ts:449, did not load
- dayjs dad46e6fe
  - noticed: src/plugin/timezone/index.js:96, 144
- cheerio b21af4924
  - noticed: src/api/attributes.ts:1139; src/api/forms.ts:213
- react-hook-form 5510d032a: nothing to try, only types changed
- marked 512524cf0
  - noticed: src/rules.ts:313

</details>

## The same trial on the owner's projects

The first trial said nothing about code an agent writes in projects with weaker tests. On 2027-01-02 the owner asked for one more run, on ten commits from six of their own projects: two command-line and server codebases, a game, a workout app and two websites. They are called A to F here, because most are private. The rule for picking commits was the same. The projects are built with a coding agent, but the commit messages do not say so.

**The three numbers**

| | Limit | Result | |
|---|---|---|---|
| Commits with an unnoticed change worth a question | at least 3 of 10 | 5 of 10 by the builder's reading | Met, if the owner agrees on three of them |
| Parts that are inconclusive | at most 30% | 26.5% (90 of 339) | Met, narrowly: 30.1% (102 of 339) after the second look below |
| Median time of a commit | at most 5 minutes | 5 minutes 30 seconds. The longest took 14 minutes 45 seconds | Not met |

**The five**

| Project | If this part were lost | Checked how |
|---|---|---|
| A, server | The app never notices that an outside service has ended a customer's access, so the "reconnect" offer that the commit adds never appears. One line registers the second call that confirms it. Without the line that call always throws, and the code reads this as "still fine" | Run with the real HTTP client, with and without the line. The commit's own 295 server tests pass without it: the unit tests use a client whose `register` does nothing, and the database tests replace the whole service |
| B, game | The new setting for the discussion time is saved and shown, and the round still lasts as long as before | All 1,230 tests of the project pass without it |
| C, workout app | The "add set" button does nothing. The function that adds the set is tested, and the action that calls it is not | All tests of the app pass without it |
| D, website | New pages whose tool works on the device tell the visitor that their file is uploaded. Three new calculators can also be empty | All tests of the site pass without it, except one file that fails on that commit anyway and reads only blog text |
| E, website | A phone held sideways opens the reader in the layout for a desktop. The function is tested with the height, and the line that calls it is not | All tests of the site pass without it |

In all five the code is right today. What is missing is a test that would say so if it broke. In four of the five the new function has a test, and the line that connects it to the app has none.

**A second look with more tests.** In A and F only the tests that the commit changed were run at first, without those that need a database or the network. That was quick, and it gave false alarms. With more tests:

| | Unnoticed at first | Tried again | Still unnoticed | Of those, worth a question |
|---|---|---|---|---|
| A, first commit | 39 | 19, the ones with an effect | 2 | 1 |
| A, second commit | 17 | 17 | 4 | 0 |
| F, first commit | 3 | 3 | 2 | 0 |
| F, second commit | 18 | 18 | 7 | 0 |

The 20 parts of A that were not tried again are imports, types and moved code. Nine test files of F fail in the sandbox without any change, and were left out.

**What this run showed that the plan does not say**

- Quick tests and true results pull against each other. The 19 parts in A took 33 minutes with the database tests. What worked was two steps: every part with the quick tests, then only the unnoticed ones with all tests.
- Most of what the list names has no effect: an import, a type, a field nobody reads, code that moved to another file. In A's first commit the one real find was 1 of 39 lines. A reader would stop before reaching it.
- "Noticed" can be a flaky test. In F a part that only brings back an unused constant came out as noticed in the run with all tests. It was not run again to make sure.
- A project's full test run can fail by itself once in a few times. In B one test takes close to its limit of 5 seconds, and passed in three runs of four. The plan refuses there, which is right, and the message should name the test.
- 267 parts were in files that no test loads, most of them screens. The list of those files is a result too.

**Every commit**

| Commit | Seconds | Noticed | Unnoticed | Inconclusive | Not loaded |
|---|---|---|---|---|---|
| A, first | 885 | 22 | 39 | 25 | 5 |
| A, second | 289 | 10 | 17 | 16 | 15 |
| B, first | 112 | 7 | 1 | 3 | 3 |
| B, second | 459 | 5 | 0 | 2 | 25 |
| C, first | 16 | 2 | 1 | 0 | 66 |
| C, second | 19 | 1 | 0 | 0 | 66 |
| D | 445 | 16 | 14 | 8 | 28 |
| E | 101 | 25 | 2 | 6 | 59 |
| F, first | 371 | 27 | 3 | 10 | 0 |
| F, second | 440 | 39 | 18 | 20 | 0 |

The seconds leave out the install. Some runs shared the laptop with other work. The two commits in the middle, which set the median, did not overlap with another run of this trial.

**The owner's decision, 2027-01-02.** The time is over its limit, so by the rule the work stopped here. The owner read the five, agreed that at least three are real problems, and decided to go on with two changes to the plan.

**The two changes, tried on the same parts.** No test ran again for this, so the run that undoes everything at once was not tried with the rules. A script applied the two rules of the scope to the recorded parts, with TypeScript 6 to compare the JavaScript, and then took the answers of the second look above.

| | Ten commits of the owner's projects | The six open-source commits of the second run |
|---|---|---|
| Unnoticed parts | 95 | 9 |
| Left after the two rules | 76 | 7 |
| Left after the second look | 39 | not done |
| Parts a test noticed that the rules would leave out | 0 of 154 | 0 of 9 |
| Inconclusive, with both changes | 27% (81 of 301) | |

All five finds stay on the lists. The longest list is then 14 entries, from website D, which has pages that no test renders.

### Section 2: every part undone and put back

A throwaway script, `node cmp.mjs picked <0-19>`, checked out each of the 20 open-source commits of section 1 and took its change apart with the built code. For every part it undid the part, put it back, and compared the bytes with the file on disk.

| | Parts | Left out | Differ |
|---|---|---|---|
| The 20 open-source commits | 98 | 8 | 0 |
| The ten commits of the owner's projects | 491 | 67 | 0 |

The five finds of the trial are all in the lists, and nothing a test noticed is left out. In nine of the ten commits every part of the trial is there again. The tenth, C second, has 55 fewer: its new files are one function that calls itself, `(function () { ... })()`, and the trial's script split off the functions inside it. By the scope they stay together. No test loads those files.

The code for this section is about 2,000 lines. The plan guessed 2,200 for the whole phase, so the phase will pass its budget of 8,800 counted lines.

### Section 3: running and judging

The two test files of the phase pass, 75 tests, and the table of exports takes 14 seconds of that. In the table about 71,600 runs fail after a part is undone, and none of them comes out as noticed, except where the export becomes another kind of thing, which the scope names as a limit. With the export check taken out the table reports hundreds of wrong answers, so it can fail.

Found while building:

- `node --check` passes an ES module with a syntax error when the file ends in `.js` and its package has no `"type"`. The text is checked as `.mjs` and as `.cjs` instead.
- `npx` puts the project's own `node_modules/.bin` on the PATH. Those entries now lead to the copy.
- A server that a failed test leaves behind could hold its port, and the next part would then look noticed. Section 4 ends what a run left behind.

Not run: Windows and Linux. The runners' output was recorded with Vitest 5.1, Jest 30 and Node 20 to 26.
