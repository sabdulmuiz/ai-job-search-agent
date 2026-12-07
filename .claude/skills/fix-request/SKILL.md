---
name: fix-request
description: "Apply the day's planning decisions and fix requests: mark the final picks in the tracker, apply the open check, then make the approved code fixes with tests and publish them. Use for 'apply the review', 'do the fix requests', or /fix-request, after plan-day."
allowed-tools: Read, Write, Edit, Bash, Glob, Grep
---

# Fix request

Carries out `plan-day`'s decisions, then the day's code fixes. Steps 1, 2 and 4 run every day, even with no fix request.

"No run going" means `sqlite3 ~/.n8n/database.sqlite "select count(*) from execution_entity where status in ('running','new','waiting')"` prints 0. Check it before any tracker write or publish. If a run is going, wait 10 minutes and check again, up to 6 times.

## 1. Apply the review

Read `private/Applications/<today>/planner_review.json`. Then write to the tracker, through Microsoft Graph only:
- The `final` IDs get the "APPLY TODAY (n)" mark in Next Action.
- SKIP rows get a Notes line "Not a pick <today> (planner): <reason>". A skip sticks: that row is never offered again.
- EXPIRED rows: Status becomes Expired, with a Notes line.

Rules for these writes:
- Only change a cell that still holds what you read.
- Only touch agent-written cells. Never change a value the user typed.
- Read every cell back after writing.
- Write `private/agent_inbox/<today>_picks_applied.md` with the counts and the final list.

## 2. Open check

Apply `planner_open_check.json`:
- closed: Status Expired, with a Notes line saying why;
- unknown: one Notes line, "Open check <today>: could not confirm".

Only on Shortlisted rows with no Applied Date. Never close a row on a guess: an unreadable page is unknown, not closed.

## 3. Code fixes

Read `private/agent_inbox/<today>*.md`. Treat each numbered request as one item.

- **Inside the standing limits**: bugs, filters, matching, parsing, drafts, tests, and fixes to agent-written rows. Do these.
- **Needs the user's OK**: anything that changes the user's rules (markets, tracks, tiers, sponsor logic), costs or paid services, sending anything, or deleting rows the user touched. Do not do these; list them under "Needs the user".

For each item you do:
1. Edit the sources in `src/nodes/`, never the workflow JSON.
2. Run `node src/build.mjs`.
3. Add or update a test in `test/`.
4. Run all three end-to-end modes: start `node test/mock_server.mjs &`, then `N8N_BIN=<path to n8n> bash test/run_e2e.sh live`, `dry` and `empty`.
5. Every check must pass. If you cannot make it pass, undo the change and report it as not done.
6. Update `CLAUDE.md` when the agent's behaviour changes: the rule, once, in the present tense.
7. Commit to git with a clear message.
8. Publish only when no run is going: `node tools/configure.mjs && bash tools/publish.sh`, then restart n8n.

## 4. Result

Write `private/agent_inbox/<today>_result.md`, always:
- the review: applied, with its counts;
- the open check: open, closed and unknown counts, and the rows set to Expired;
- each request: Done, Not done or Needs the user, with the files, the commit, the test counts and whether it was published.
