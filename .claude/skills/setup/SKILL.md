---
name: setup
description: "Set up the job search agent for a new user: interview them (or read their CV), write their private profile and settings, create the tracker from the template, list the n8n credentials to add, build, configure, import and run one dry run. Use for 'set up', 'get started', 'install', 'configure the agent', or /setup. Use --section to redo one part (profile, tracks, markets, titles, proof, templates, preferences, examples, tracker, credentials)."
allowed-tools: Read, Write, Edit, Bash, Glob, Grep
---

# Setup

Gets a new user from a fresh clone to one working dry run. Talk in plain, short sentences: the user may not be technical. Ask one group of questions at a time and show what you wrote before moving on.

Everything personal goes into `private/` (git ignores it). Never write a name, e-mail, phone number, employer, contact or target company into a tracked file. Check with `git status --short` at the end: only `private/` content may be new, and it must not show up.

## Before you start

- Check the tools: `node -v` (24 or later), `python3 --version`, n8n installed (`n8n --version`, or ask where it is), `pdflatex` (only for CVs). Say what is missing and how to install it; do not install anything that costs money.
- `--section <name>`: do only that part, then rebuild and re-run the dry run.
- Already set up (`private/settings.json` exists, for example after `git pull`): compare the user's files with the current defaults in `src/nodes/config.js`, `tools/configure.mjs` and `.claude/skills/reach-out/templates.md`, list only what is new or missing, ask about those, then rebuild and configure. Never redo the parts that are already done.

## 1. Profile (`--section profile`)

Ask for their CV (a file path or pasted text) or interview them: current or last roles with dates, two or three results with real numbers, education, tools they use, the languages they speak, where they live and where they can work. Write:

- `private/cv/profile.md`: header (name, phone, e-mail, location rule by market), education, background, target roles and markets, the track-to-master table, and money rules (which figure to show in which currency; never converted at a rate). The `tailor-cv` skill reads it.
- `private/profile_config.txt`: the Config blocks with their own text, written exactly in the shape of the same blocks in `src/nodes/config.js`: `profile: [...]`, `sender_first_name`, `fallback_proof`, `profile_names`. Every number in a proof point must be in the profile text.
- If they have master CVs in LaTeX, copy them to `private/cv/masters/`. If not, offer to build one per track with the `tailor-cv` template later.

## 2. Tracks, markets and titles (`--section tracks`, `markets`, `titles`)

Show the defaults in `src/nodes/config.js` (`tracks`, `markets`, `market_priority`, `exclude_title_keywords`, `max_years_required`, `languages_spoken`) and ask what to change. The repository is set up for the UK job market; see `docs/ADAPTING.md` for other countries. Write their changes into `private/profile_config.txt` only when the block is one `tools/configure.mjs` copies; otherwise explain that the change is a code change in their own fork and make it there with a test.

Then ask where they live and what they speak, and write the answers to `private/settings.json`. The repository ships with no home country, the time zone Europe/London and English only, so ask every user:

- `home_country`: the country they live in now. A remote role counts as Remote only when it can be done from there.
- `time_zone`: their time zone as an IANA name (for example `Europe/London`). Runs are dated in it.
- `languages_spoken`: every language they can work in. A posting that requires another one is held.
- `home_words`: their city and country in lower case. Drafts for markets in `drafts_no_home_markets` leave out sentences that name them. Leave it empty if they live in the market they apply in.

`tools/configure.mjs` copies the four into their own workflow copy; no tracked file changes.

## 3. Proof points and outreach templates (`--section proof`, `templates`)

One proof point per track (`fallback_proof`), in their words, one number at most. Then the note templates: copy `.claude/skills/reach-out/templates.md` to `private/Applications/outreach_templates.md` and fill the placeholders with them (sign-off name, proof points, alumni school if any).

## 4. Preferences and deal-breakers (`--section preferences`)

Ask: sectors they favour, company size, salary floor by market, on-site or remote, roles or companies they will never take, visa or work-permit limits. Write them to `private/Applications/answer_bank.md` (section "Preferences") and the matching Config blocks (`favoured_sectors`, `low_pay`, `targets.never`) in `private/profile_config.txt`. The fit score and the planner read them.

## 5. Written examples (`--section examples`)

Ask for three to five short accounts of past work (situation, task, action, result), in their words. Save them to `private/cv/achievements.md` with a first line saying they may be used in CVs and interview answers. `interview-prep` builds answers only from these and the CVs.

## 6. Tracker (`--section tracker`)

`python3 tools/upgrade_tracker.py sample-data/job_search_tracker_template.xlsx private/my_tracker.xlsx` makes their tracker; they upload it to OneDrive and add their target companies to the Target Companies table. Ask for the two workbook IDs (the part after `resid=` in the OneDrive link) and write them to `private/settings.json` as `workbook_id` and `test_workbook_id` (a second copy for dry runs). Excel on OneDrive works out of the box; another tracker means swapping the Excel nodes (see `docs/ADAPTING.md`).

## 7. Credentials (`--section credentials`)

List the credentials to create in n8n (Credentials > Add credential), from `SETUP.md`: Microsoft Excel (OAuth2), Groq and Gemini (Header Auth, `Authorization: Bearer <key>`), Serper and Hunter (Header Auth, `X-API-KEY`), optional Apify, JSearch, Outlook and Companies House. Never ask for a key in chat and never write one to a file: the user types keys into n8n only. Then ask for each credential's id and name (n8n shows them in the credential's URL and title) and write them to `private/settings.json` under `credentials`.

## 8. Build, configure, import, dry run

```bash
node src/build.mjs
node tools/configure.mjs
bash tools/publish.sh
```

Then open the workflow in n8n and run it once from the editor: a manual run is a dry run (it reads the tracker and writes only to the test workbook). Read the execution with the user: errors by node, rows written to the test workbook. Fix what fails (most often a missing credential) and run again.

## 9. Finish

Tell the user what runs by itself (the morning run once they install the schedule helpers in `tools/catchup/`), what they do each day (`/review-run`, `/build-packs`, `/apply-assist`, `/reach-out`), and where their private files are. Confirm `git status --short` shows nothing personal.
