# Phase 18 progress

## Is it worth building?

The trial of section 1 ran before the approval, outside this repository. The owner asked for that order on 2027-01-02, after the sixth review of the plan: if the idea fails, no more work goes into the plan.

**The projects, named before the first run:** cheerio, jotai and immer (Vitest), react-hook-form and dayjs (Jest), marked and nodemailer (`node --test`). Each is one package, in JavaScript or TypeScript.

**The commits, picked by rule:** the newest on the default branch that touch both source and tests, without merges. Ten whose message names a coding agent and ten others, taken in turns over the projects in this order: cheerio, react-hook-form, marked, jotai, nodemailer, immer, dayjs. No dayjs commit names an agent.

**The three numbers**

| | Limit | Result | |
|---|---|---|---|
| Commits by agents with an unnoticed change worth a question | at least 3 of 10 | 0 of 10 by the builder's reading. Four had unnoticed parts, all of them clean-ups or speed | Not met. The owner's ruling is open |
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
