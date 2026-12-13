# Changelog

## Weekly update 2026-12-14

- UK job code check: a role passes when at least one of the two checks gives a code that clears the bar (RQF 6+ or the shortage list); it is held only when both checks answer and neither clears. Runner-up codes, confidence and share of duties are named in the note and never block.
- A UK sales role (3556) clears only on its duties (two account-ownership duties, not mainly prospecting) and a stated base of at least the new-entrant rate; OTE never counts as base pay, also when only the posting's text calls the range OTE.
- UK Manager, Lead, Head, Principal, Staff, Director, VP and AVP titles are held at intake; a Senior analyst title is kept when it asks 3 years or fewer.
- Quotes from the posting may come in pieces; code fields the model puts beside the postings are lifted into the posting; UK rows whose check did not finish are counted in the summary email.
- A division, brand or unit "of" the company named in the posting is the same employer, not a go-between.
- Posting-text queue: a daily cap of 40 pages (LinkedIn at most 30), a planner reader and drop folder, closed postings remembered, and `tools/text_queue.mjs report`.
- More roles a run: up to 250 roles reach Intake, 26 are scored, the waiting list holds 400; the summary says how many waiting roles aged out.
- Indeed runs at most 12 searches a run; the browser reader has a second, queue-only pass.
- The contact check refuses a reshare as the role's poster.

## 1.0.0

The first public release.

- Twelve skills with slash commands, from `/setup` to `/interview-prep`, packaged for Claude Code and claude.ai.
- `/setup` writes your private profile and settings; `tools/configure.mjs` and `tools/publish.sh` make and publish your own copy of the workflows.
- UK market built in: the Skilled Worker sponsor register, Companies House, ONS pay notes, UK job boards. The Netherlands and the Gulf as worked examples.
- Postings cleaned before any model reads them; suspicious apply links, agencies and task-job postings flagged.
- Tailored one-page CVs with an honest ATS ceiling, counted form answers, an echo check and a second reader.
- Outreach to the right person, with your templates, after your approval.
- Every setting in one table (`docs/CONFIG.md`), the rules in `docs/RULES.md`, costs and stops in `docs/COSTS.md`.
