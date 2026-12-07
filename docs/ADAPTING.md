# Make it yours

The agent is set up for the UK job market, and for one person's tracks. Every part that depends on the country or the kind of role lives in one place. Change it there, add a test, and run the three end-to-end modes (`bash test/run_e2e.sh live`, `dry`, `empty`).

| You want to change | Where |
|---|---|
| Markets, their order and place names | `markets`, `market_priority`, `home_country`, `time_zone`, `company_place_words` in `src/nodes/config.js`; `marketInfo` in `src/nodes/_helpers.js` |
| Kinds of role (tracks) and title lists | `tracks`, `track_priority`, `title_track_first`, `exclude_title_keywords`, `max_years_required` in Config; `trackFromText`, `titleTrack`, `excludedTitle` in `_helpers.js` |
| The sponsor or work-permit check | `sponsor_check` (UK) and `nl_sponsor` (Netherlands) in Config; `sponsorIndex`, `sponsorFind`, `nlIndex`, `nlFind` in `_helpers.js`; the nodes from `Sponsor Register Info` to `Sponsor Finish`, and `NL Register Fetch` to `Save NL File`, in `src/build.mjs` |
| Residence, nationals-only and clearance holds | `residence_check`, `nationals_only`, `clearance_patterns`, `work_auth_patterns` in Config |
| Job boards and alert sources | `sources` (alert e-mails, Apify, JSearch) and `discovery` (search terms, boards) in Config; careers-site readers in `src/nodes/_careers.js` |
| The pay note | `uk_pay` in Config and `src/data/uk_pay.json` (ONS tables); `tools/uk_pay_update.py` checks for a new edition |
| Pay floors and low-pay flags | `low_pay`, `uk_salary_check`, `fit_adjust` in Config |
| Languages | `languages_spoken`, `languages_watch`, `languages_native`, `languages_written` in Config |
| Currency in drafts and CVs | `currency`, `currency_figures` in Config; the currency table in your `private/cv/profile.md` |
| The tracker | The Excel nodes in `src/build.mjs`; tables and columns in `sample-data/workbook_schema.json` |
| Outreach templates and proof points | `private/Applications/outreach_templates.md`, and `outreach_templates`, `fallback_proof`, `proof_by_need` in your `private/profile_config.txt` |

## How the Netherlands check was added

The UK check came first: download the register, index it, match each company by brand, legal name and Companies House, then hold roles whose employer is not licensed. The Netherlands check reuses the same shape:

1. **Fetch**: `NL Register Fetch` reads the IND public register page once a run, with an honest User-Agent, and keeps the last good copy in `files_dir`.
2. **Index**: `nlIndex` parses names, KVK numbers and the "last updated" date.
3. **Match**: `nlFind` matches like the UK check (confirmed names, exact, same letters without spaces, same brand), and answers Yes, No or Check.
4. **Use**: Intake skips a Netherlands target that is No; Filter Postings holds its roles; Build Run Output writes the answer to Target Companies; the Dashboard warns when the register copy is old.
5. **Test**: `test/check_sponsor.mjs` and the end-to-end fixtures cover each answer.

## Worked example: use it in Germany

1. **Market**: add `Germany` to `markets` with its places (Berlin, Munich, Hamburg, Frankfurt, Cologne) and the `gl` code `de`, and put it in `market_priority`.
2. **Language**: German postings are common. `languages_native` already reads German; set `languages_spoken` to include German if you speak it, or the agent holds roles that require it.
3. **Work permit**: Germany has no public sponsor register. Turn the sponsor hold off for Germany (as for Remote), and add a residence rule in `residence_check` for postings that say "EU citizens only" or "valid German work permit".
4. **Pay**: add a `low_pay.usual_usd_year` figure for Germany. If you hold an EU Blue Card route in mind, add the yearly floor as a flag the same way `ie_floor_eur` works for Ireland.
5. **Sources**: add German boards to `discovery` (StepStone and the like through Google only), and an Apify Indeed country `de`.
6. **Currency**: add `EUR` figures for Germany to `currency_figures` and your CV profile's table.
7. **Test**: add a German posting to the mock (`test/mock_server.mjs`) and a check in `test/check_markets.mjs` that it lands in Germany with the right holds. Run the three end-to-end modes.

## Tell us your numbers

If you adapt it, open an issue with your before and after: roles found per run, roles ready to apply, replies per 100 notes. It helps the next person choose what to change.
