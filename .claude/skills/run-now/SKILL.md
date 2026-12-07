---
name: run-now
description: "Start one live run of the job search agent now, wait for it to finish and hand over to review-run. Use for 'run the agent', 'start a run', 'search now', or /run-now. The same run starts by itself every morning once the schedule is installed."
allowed-tools: Bash, Read
---

# Run now

Starts one live run through the agent's own run link, the same way the morning schedule does.

1. Check that no run is going: `sqlite3 ~/.n8n/database.sqlite "select count(*) from execution_entity where status in ('running','new','waiting')"` prints 0. If a run is going, say so and wait for it instead of starting another.
2. Start it: `bash tools/catchup/agent_control.sh run`. It calls `http://localhost:5678/webhook/job-agent-run` with the private token from `~/.job-search-agent/token` in a header (never in the address). Replies:
   - "Started" = a live run is going.
   - "Already running" = wait for that one.
   - "not published" or "not reachable" = n8n is stopped or the workflow is not published: say so and point to `SETUP.md`.
   - No token = run `bash tools/catchup/install_catchup.sh`, then `node tools/configure.mjs` and `bash tools/publish.sh`.
3. Wait: check the count above every 2 minutes, for up to 60 minutes. A normal run takes 10 to 40 minutes.
4. When it ends, run the `review-run` skill for today.

A run started this way counts against the same daily limits as the scheduled one (model tokens, search credits, LinkedIn pages). A second run within `run_guard.light_after_hours` of a full run is a light run: it skips the searches and only refreshes picks, the inbox and drafts.
