---
date: 2026-12-31
topics: ["decision-records"]
paths: ["docs/adr/**"]
---

# New decision records are named after the task that adds them

## Context

Orbit builds several tasks at once, each on its own branch. Every new record took the next free number in `docs/adr/`, which a branch can only work out from the records it has, so parallel tasks took the same one. That broke main's CI four times and blocked several PRs.

## Decision

- A new record is named after the task that adds it. A task's first record is `T48`, in `T48-<title-slug>.md`
- Its later records add a letter: `T48b`, then `T48c`
- `adr.py new` takes the task from `--task`, or else from the branch name, such as `orbit/t48-name`
- The next free number is used only when asked for with `--number`, for work that has no task
- Existing records keep their numbers and file names, and references to them don't change
- Both kinds live in the same folder, and either can supersede or amend the other

## Alternatives rejected

- **The next free number**: parallel tasks took the same one, which broke main's CI four times and blocked several PRs
- **A number suffix, such as `T48-2`**: a title can start with a number, so `T48-5-sets-…` could be read either way
- **Renaming the existing records**: every reference to them would have to change, including those on open branches

## Consequences

- Records from different tasks can't clash
- A reference no longer shows which of two records came first. Use the `date` in the frontmatter
- Numbered records can still clash until open branches have merged, and so can records added with `--number`. `check` finds this and `renumber` fixes it
