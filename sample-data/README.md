# The tracker

`job_search_tracker_template.xlsx` is the tracker template: an Excel workbook with one table per sheet, the drop-downs, the Dashboard's formulas and a Guide sheet. The agent reads and writes it on OneDrive through Microsoft Graph. Every row in this folder is made up.

`/setup` makes your copy with `python3 tools/upgrade_tracker.py sample-data/job_search_tracker_template.xlsx private/my_tracker.xlsx`. You upload it to OneDrive, upload the template a second time as your test copy (dry runs write only there), and give `/setup` the two workbook IDs. Run the same command on a tracker you already have: it keeps your rows, colours, drop-downs and formulas, and adds the agent's tables and columns. [SETUP.md](../SETUP.md#2-make-your-tracker) has the steps.

<img src="../assets/readme/tracker_pipeline.png" width="100%" alt="The tracker's Pipeline sheet, columns A to P, filled with made-up demo rows: company, role, track, market, tier, source, salary, CV version, applied date, status and contact.">

## The sheets

| Sheet | What it holds |
|---|---|
| Guide | How to use the tracker, and which columns are yours and which the agent's |
| Dashboard | This week's pace, the funnel, warnings, the last run's counts and the control box (`ControlTbl`: Agent, Paused Until, Market Focus, Daily Applications Target, As Of) |
| Pipeline | One row per role: company, role, track, market, tier and fit, links, salary, CV version, status, dates and the contact |
| Outreach | One row per note or e-mail: the person, the channel, the draft, when it was sent, the reply and the follow-up |
| LinkedIn Queue | Values the run writes: drafts not sent yet, follow-ups to send, people to find |
| Target Companies | The companies to research: market, tracks, sector, careers page and system, sponsor status, when last researched |
| Weekly KPIs | Your weekly targets and actuals: applications, notes, referral asks, follow-ups and the reply rate |
| Holds | Every role the agent left out, with its reason and link |
| Runs | One row of counts per run: roles found, scored and shortlisted, tokens and credits used, source health |
| Suppression | Names the agent leaves alone (a type, a value and the reason), such as a company you never want contacted |

Your columns (Applied Date, Outreach Date, Date Sent, Replied?, Outcome and the like) are never written by the agent, apart from the stated exceptions in [docs/RULES.md](../docs/RULES.md). The agent's columns sit to the right of yours.

Every table and column, with the formulas the agent writes, is in [`workbook_schema.json`](workbook_schema.json). The `demo_*.csv` files hold the made-up rows used for the picture above.
