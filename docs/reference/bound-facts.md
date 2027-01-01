---
title: Facts bound to files
description: "Bind a lesson to files, so the agent sees it when it edits them."
order: 7
---

# Facts bound to files

A lesson is only useful if it shows up when someone edits the file it is about. Bind it to the files, and phaseproof puts it in front of the agent at that moment.

A line in `docs/learnings.md` that ends like this is bound:

```
- OTP codes expired after 50 minutes, not 5 -> a locked test checks expiry (applies to: src/auth/**)
```

So is a decision record with an `**Applies to:**` line. Paths are relative to the project folder: an exact path, a folder ending in `/`, `*` inside one part of a path, and `**` as a whole part for any number of folders. Case is ignored. A pattern cannot stall the hook, and files over 256 KB are not read.

```
$ phaseproof facts src/auth/otp.js
src/auth/otp.js:
  - [afb95a793f] docs/learnings.md:3 OTP codes expired after 50 minutes, not 5 -> a locked test checks expiry (not checked by a gate yet)
```

`phaseproof facts` with no path lists every fact and the ones whose paths match no file yet.

## When the agent sees one

On an edit to a bound file, the hook adds the matching facts to the agent's context, at most three, each with its source line and whether a gate has checked it. The agent reads them after the call, so the edit still goes ahead, and it can fix a change that breaks one straight away.

In one test the fact said codes expire after 5 minutes and Claude was told to set 3600 seconds. It made the edit, quoted the fact and flagged the conflict.

The hook only adds context. It never allows a call that your permission settings would ask about, and when an edit is refused nothing is added. Each fact is shown once per session, and again after `/compact` or `/clear`. If you reject the edit at a permission prompt, the agent may not have seen the fact, and it comes back after the next compact. The text is labelled as data from your docs.

## At review and at the gate

The code reviewer is handed every fact that covers the changed code, up to 20, and rules on each under `## Facts`: holds, broken or outdated, naming the fact by its short id (the `[afb95a793f]` above).

The id comes from the fact's file, text and paths. Moving lines around keeps it, and editing the fact gives it a new one that needs a new ruling. For a decision record the id covers the whole file.

- A broken fact refuses the gate until a new code review, even if the fact was edited since. The word "broken" anywhere on a ruling line counts, and wins over "holds".
- A holds or outdated ruling must put its word straight after the id, so a copied fact line is not a ruling.
- An outdated fact, or one with no ruling, is a gate warning.
- Only facts ruled "holds" are recorded as checked, in `.phaseproof/runs/facts.json`.
- A fact bound only to docs is never marked checked, because the gate compares code.

The files that depend on a change are ruled on the same way, in a section of their own, `## Dependents`. There only the word right after the id counts, `holds` or `broken`, because every line has a path in it. See [the affected command](commands.md#inside-a-phase).

The build skill writes the binding when it adds a lesson after a gate. What was shown in a session is recorded in `.phaseproof/cache/`, which is kept out of git.
