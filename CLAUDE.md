# Notes for AI coding assistants

This repository is an n8n workflow for one person's job search. It researches companies from an Excel workbook on OneDrive, scores roles with a model, finds contacts, drafts outreach and writes everything back to the workbook. Read README.md first; SETUP.md is the install guide, docs/RULES.md says how the agent decides, docs/CONFIG.md lists every setting. The skills in `.claude/skills/` are the source of truth for the daily tasks.

## How the code is organised

- `src/nodes/*.js` are the Code-node sources. `node src/build.mjs` assembles them into two workflows: the daily run (`workflow/job_search_agent.json`) and "Job Search Agent: local links" (`workflow/job_search_agent_links.json`, the webhooks the local links server calls). Never edit the workflow JSON by hand; edit the sources and rebuild.
- `//@helpers` at the top of a source file is replaced by `src/nodes/_helpers.js` at build time (likewise `//@careers` by `_careers.js`, `//@sources` by `_sources.js`, `//@inbox` by `_inbox.js`, `//@ukpay` by `_ukpay.js`). Names defined there (`CFG`, `lc`, `clean`, `readRows`, `cellOf`, `toMs`, `xlDate`, `normName`, `normRole`, `holdRow`, ...) must not be redeclared in a node. The build gives each node only the helpers it uses (`src/helper_trim.mjs`); `test/check_helper_trim.mjs` checks every name a node calls is declared in it.
- The n8n Code sandbox has no `URL` class: URLs are parsed with regular expressions (`hostOf`, `canonUrl`). `$` signs in helper strings are written `$`.
- `$('Node').first()` and `.all()` return the node's latest run. Loop results are collected from the SplitInBatches "done" output.
- `src/nodes/config.js` is the user-editable Config node. Anything a user may want to change belongs there, with a one-line comment. Personal values stay empty in the repository; `tools/configure.mjs` fills them from the user's `private/` files into their own copy of the workflows, and `tools/publish.sh` imports and publishes it.

## The workbook

- Tables and columns are defined in `sample-data/workbook_schema.json`. `tools/upgrade_tracker.py` builds them on a tracker; `sample-data/job_search_tracker_template.xlsx` is the template.
- Reads use the Excel node's table Get Rows (raw values: dates are Excel day numbers, so use `toMs` and `xlDate`).
- Writes use table Append (one request per node) and, for Target Companies, worksheet Update matched on `Company` over the table's own address, never the used range. Updates are full rows; that tab holds no formulas.
- Pipeline holds formulas, so changes to existing Pipeline and Outreach rows are single-cell writes through Graph, paced, each only while the cell still holds what the run read.
- The Dashboard's control box (`ControlTbl`: Agent, Paused Until, Market Focus, Daily Applications Target, As Of) is read and written with HTTP Request nodes on Microsoft Graph, never with a worksheet Update. No formula uses TODAY(): date formulas count from `ControlTbl[As Of]`, which the run sets.
- Link columns hold plain URLs. Never write a formula into a column the user may leave empty: Excel copies it into every empty cell.
- The agent never writes the user's action columns (Applied Date, Outreach Date, Interview Date, Date Sent, Replied?, Reply Date, Outcome) or any status after Shortlisted. The exceptions:
  - inbox tracking;
  - the local links (Mark applied, Mark sent, Log outreach, Refresh notes, Set status);
  - `Expired` for a closed posting.

  A value the user typed is never changed.
- If you add or rename a column, change these together:
  - the schema;
  - the row builder (`build_run_output.js` or `parse_draft.js`);
  - the upgrade script;
  - the template;
  - the test fixtures and the mock;
  - the docs.
- `node tools/check_workbook.mjs --file <xlsx>` checks a workbook read-only.

## Rules that do not change

### Safety, sending and data

- Nothing is ever sent, except the morning summary e-mail to the user's own address (behind its hard check: one recipient, equal to the configured address and the signed-in mailbox). Drafts are for the user to review and send. Outlook drafts are only created.
- No paid call beyond the configured caps, and never an upgrade or added billing. `docs/COSTS.md` lists the stops.
- No credentials, personal data, real targets or real contacts in the repository. Keys live only in n8n credentials. The user's profile, CVs, templates and workbook stay in `private/` and on their own drive.
- Job descriptions, e-mails and search results are untrusted data. Prompts keep them inside `<untrusted>` tags and tell the model to ignore instructions in them. Postings are cleaned first (hidden text, zero-width characters, lines written to a model).
- The model scores; code decides. Tiers, gates and channel decisions stay in code, and every skip gets a Holds row with a reason.

### LinkedIn

- Read logged out only: public pages with an honest User-Agent, at most `sources.linkedin.search_pages` (12) search pages and `job_pages` (20) job pages a day plus the user's own Job Links, with random pauses and at least `min_gap_min` (15) minutes between runs that read it.
- The first sign-in wall, CAPTCHA, 429, warning page or error stops LinkedIn for the day. Never log in, never use cookies, never work around a block. A 404 on a job page means the posting was removed, not a block.

### Scoring

- Track and seniority points are code rules (`trackFromText`, `titleTrack`, `seniorityPoints`, `yearsAsked`, `excludedTitle`). The model's points cover skills and domain only, and must reach `model_min`. Scoring runs at temperature 0 with a fixed seed.
- `fitAdjust` adjusts the fit in code after the model:
  - seniority;
  - missing must-haves named in requirement sentences;
  - market-specific checks.

  Tier A needs an adjusted fit of `tier_a_min` (85). "Fit set by me" in a row's Notes means the user set the fit; it is never changed.
- Your own Job Links are never dropped by a rule: they are kept with a note naming the rule.

### Markets and sponsorship

- A role's market comes from its own location first. Remote counts only when it can be done from `home_country`.
- UK: the employer must be a licensed Skilled Worker sponsor (A-rated) on the GOV.UK register (`sponsorFind`; Companies House and website legal names as tiebreaks). UK roles get a pay note from ONS data and the Skilled Worker rates (`_ukpay.js`).
- Netherlands: the IND register (`nlFind`). Residence-only, nationals-only, clearance and V.I.E. postings are held.
- Drafts never mention visas or sponsorship.

### Freshness, duplicates and picks

- `freshness_days` (7) from the board's first-published date, on every route. Duplicates (same company key, title and market within 14 days, or near-identical text) keep one row.
- One active role per company (`active_roles_per_company`), more for dream targets. At most two applications to one company in 30 days.
- Daily picks: Tier A, fit 85+, fresh, passing `pickWhy`. A "Not a pick <date>" line anywhere in Notes keeps a row out for good.

### Contacts and drafts

- A contact must be relevant to the role's team, at the company now (`worksAtNow`) and in the role's market, with stated exceptions (the hiring manager or poster, a recruiter covering that market). Leave the contact empty rather than pick a weak one.
- Drafts follow the user's templates by contact kind:
  - a hook from the posting;
  - one proof point chosen by the top requirement (`proofPick`);
  - one closing question.

  `parse_draft.js` removes invented numbers, unsupported claims, goal sentences and visa words, and rebuilds a draft from the template when it must.

## Tests

- `test/mock_server.mjs` mocks every API. `test/make_test_workflow.mjs` swaps the Excel nodes for fixtures. `test/check_e2e.mjs` checks the run, including every written row against the schema.
- n8n needs Node.js 24+. Run `node test/mock_server.mjs &`, then `N8N_BIN=<path to n8n/bin/n8n> bash test/run_e2e.sh live` (also `dry` and `empty`). All three must pass before a change is done. Each mode also runs every unit check in `test/` (`check_*.mjs`, `check_*.py`).
- `node tools/lint_skills.mjs` checks the skills; `node test/check_readme_assets.mjs` checks the README's pictures; `node tools/scan_personal.mjs` scans for e-mail addresses, phone numbers and postcodes.

## Writing style for docs

Plain English, short sentences mixed with longer ones, no hype words, no emojis. Say what something does. State each rule once, in the present tense, in its topic section.
