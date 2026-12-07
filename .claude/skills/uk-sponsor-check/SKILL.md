---
name: uk-sponsor-check
description: "Check whether one company is a licensed UK Skilled Worker sponsor (A-rated) on the GOV.UK register, using the agent's own matching and your confirmed names. Use when asked 'is this company a UK sponsor?', to confirm a 'UK sponsor unclear' hold, or before adding a confirmed name, or /uk-sponsor-check."
allowed-tools: Bash, Read, Edit
---

# UK sponsor check

Checks one company name against the latest local copy of the GOV.UK Register of Licensed Sponsors (Workers), with the agent's own matching (`sponsorFind` in `src/nodes/_helpers.js`). It reads only local files; nothing is downloaded or sent.

## Run

```bash
node .claude/skills/uk-sponsor-check/sponsor_check.mjs "Company name"
```

Add `--json` for machine-readable output, or `--register <csv>` to use another register copy. By default it reads `~/.n8n-files/job-agent/sponsor_register.csv`, which the agent refreshes on every run.

## What it reports

- Sponsor: Yes, No or Check.
  - **Yes**: the Skilled Worker route with an A rating.
  - **No**: not on the register, B-rated, another route only, or confirmed as not a sponsor.
  - **Check**: several possible names.
- Register name, rating, routes and town.
- How it was matched:
  - `confirmed`: from your confirmed names.
  - `exact`: the same name without Ltd, Limited, PLC, LLP, UK, Group, Holdings, International or The. Case, punctuation, accents and "&"/"and" are ignored.
  - `same brand`: the brand plus only company words, such as "Brand Payments UK Ltd".
  - `loose` / `contains`: possible names to confirm.
  - The brand is also tried without a bracket, without ".com", without a region at the end ("EMEA", "MENA") and as the parent in "X by Parent".

## Confirming a name

When the answer is Check, or a brand trades under another legal name, look up the legal name in a free source: the company's website footer or imprint, its terms, or Companies House. Add it to `sponsor_confirmed` in `private/settings.json`:

```json
"Brand": { "name": "Exact Register Name Ltd", "source": "where you found it", "kind": "legal name or parent", "date": "YYYY-MM-DD" }
```

An empty `name` means the brand is confirmed as not a sponsor. Then run `node tools/configure.mjs && bash tools/publish.sh` so the agent uses it, and run this check again.

The town on the register is only a tiebreak between two names. It is never a reason to say No.
