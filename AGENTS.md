## Decisions

Architecture decisions live in `docs/adr/`. Before planning or changing code, run `python3 docs/adr/adr.py find <paths you'll change>` and read the records that bear on the change.

Keep to the decisions unless the user asks for something different.

When you make a decision that's expensive to reverse, or replace an earlier one, record it in the same PR with `python3 docs/adr/adr.py new` (see `new --help`), then run `python3 docs/adr/adr.py check`.

A new record is named after the task that adds it: `T48-<title>.md` for task T48's first, then `T48b` and `T48c` for its second and third. `new` reads the task from a branch such as `orbit/t48-name`, or from `--task T48`. Without a task, `new --number` takes the next free number. Older records keep their numbers.
