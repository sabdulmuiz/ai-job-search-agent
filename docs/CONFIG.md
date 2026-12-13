# Settings

Every setting lives in one place: the **Config** node, built from `src/nodes/config.js`. Change it there, run `node src/build.mjs` and import the workflow again. This table is generated from that file, so it always matches the code; the comments in the file say more.

Private values (your profile, target lists, the run-link token, your e-mail address) stay empty in the repository. The `/setup` skill fills them in your own copy.

### Your Job Search Tracker: an Excel workbook on OneDrive, prepared with tools/upgrade_tracker

| Setting | Value | What it does |
|---|---|---|
| `excel_workbook_id` | `''` |  |
| `test_workbook_id` | `''` |  |
| `workbook` | | tab and table names, as tools/upgrade_tracker.py makes them |
| `workbook.control` | `{ sheet: 'Dashboard', table: 'ControlTbl' }` | Agent On / Paused (the Run and Pause buttons) |

### Run mode

| Setting | Value | What it does |
|---|---|---|
| `manual_runs_live` | `false` |  |
| `run_link` | `{ token_sha256: '' }` |  |
| `run_guard` | `{ runs_timeout_s: 60` |  |
| `power_file` | `'power_state.json', power_fresh_min: 10 }` | a scheduled or catch-up run starting less than this many hours after a full live run finished is a light run (no alerts, Apify, JSearch, LinkedIn search, discovery, company research or alumni searches; inbox, open check and picks still run). 0 = off // the Runs table read gives up after this many seconds (3 tries); the run then stops cleanly |

### Models

| Setting | Value | What it does |
|---|---|---|
| `llm.providers.gemini` | `{ base_url: 'https:` | generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.8-flash', json_mode: true, seed: false, extra: { reasoning_effort: 'low' }, max_tokens: 12000, daily_requests: 18, |
| `llm.providers.quota_tz` | `'America/Los_Angeles', quota_utc_offset_min: -480 }` | its free quota resets at midnight Pacific time; the 18 count from then |
| `llm.providers.groq` | `{ base_url: 'https:` | api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', json_mode: true, seed: true, extra: { reasoning_effort: 'low' }, tpm: 8000, pace: 0.85 } |
| `llm.company_reserve` | `30000 }` | no new company is scored once the day's tokens reach stop_scoring_at minus this (room for pick re-scoring); deferred_by_budget |
| `llm.score` | `['groq']` | LLM call 1: rubric scores + contact pick (rule-following, structured JSON) |
| `llm.draft` | `['groq', 'gemini']` | LLM call 2: LinkedIn note + email (B5: Groq first; Gemini is the fallback) |
| `llm.fallback_timeout_s` | `25` | the draft step's Gemini call gives up after this many seconds, with no retry (a hang costs under a minute) |
| `llm.uk_check` | `['gemini']` | the UK job code's independent second check (another model than scoring; Gemini's daily allowance) |
| `llm.discover` | `['groq']` | discovery only: one call a day that turns Google results into title / company / location |
| `llm.temperature_score` | `0` | scoring: no randomness, so the same posting gets the same points |
| `llm.seed_score` | `7` | fixed seed for scoring, sent to slots with seed: true (Groq honours it on a best-effort basis) |
| `llm.score_desc_chars` | `6000` | characters of each description sent for scoring (responsibilities and requirements: usefulText) |
| `prompt_versions` | `{ score: 'score-v53', outreach: 'outreach-v24' }` | bump when you edit a prompt or the scoring rules |
| `calibration` | `{ learned_examples: [], version: '', max_examples: 8 }` |  |

### Caps (bounded daily batches, best candidates first)

| Setting | Value | What it does |
|---|---|---|
| `caps.daily_company_cap` | `20` | companies researched per run (the daily schedule, the catch-up and the evening backlog run; 12 until 2 Dec 2026) |
| `caps.run_now_company_cap` | `20` | the cap for a run you start with the Run button (Run ID "...-link") |
| `caps.max_postings_per_company` | `3` | freshest matching postings scored per company (your Job Links always count) |
| `caps.hunter_daily_cap` | `4` | unique contacts looked up in Hunter per run (free plan = 50 credits a month; 4 since 5 Dec 2026, the user) |
| `caps.hunter_min_left` | `5` | no Hunter lookup once credits left are this many or fewer |
| `caps.hunter_tiers` | `['A']` | tiers that get a Hunter lookup |
| `caps.hunter_enrich` | `true` | also run Hunter person enrichment (location check + phone, ~0.2 credit) |
| `caps.hunter_enrich_without_email` | `true` | no email found: still enrich by LinkedIn handle to look for a phone number |
| `caps.max_search_results` | `20` | LinkedIn results passed to the model |
| `caps.pause_seconds` | `8` | wait between companies (free-tier rate limits) |
| `freshness_days` | `7` | a posting must be dated within this many days of the day it is added (your own Job Links excepted) |
| `new_posting_hours` | `24` | a posting this new gets "New (24h)" in Notes and ranks first in its tier |

### Same-company sweep

| Setting | Value | What it does |
|---|---|---|
| `same_company_sweep` | `{ enabled: true, recent_days: 14, days: 30, discover_max: 20...` | discover_max: free careers-page reads a run for companies with no known board (newest rows first) |
| `board_check.boards` | `['greenhouse', 'ashby', 'lever', 'workable', 'pinpoint', 'sm...` | boards read every run (others stay on the normal research cycle). |
| `board_check.careers_sites` | `true` | also read every company's own careers site (careers_sites readers) |
| `board_check.careers_parallel` | `4` | careers sites read at a time (each site is still paced on its own) |
| `board_check.careers_time_s` | `200` | no new careers site is started after this many seconds (n8n stops a Code node at 300 s) |
| `board_check.batch_size` | `5` | boards read at a time |
| `board_check.mark_expired` | `true` | false = list expired rows in Holds only, never change Status |

### Netherlands sponsor check

| Setting | Value | What it does |
|---|---|---|
| `nl_sponsor.min_rows` | `5000` | a page with fewer rows is not trusted (the saved copy is used) |
| `nl_sponsor.max_age_days` | `7` | the saved copy is stale after this (Holds line, Runs nl_register, Dashboard warning) |
| `nl_sponsor.confirmed` | `{}` | brand -> register name ('' = not a sponsor): private/nl_sponsor_confirmed.json (filled by private/configure_workflow.mjs) |

### UK sponsor check

| Setting | Value | What it does |
|---|---|---|
| `sponsor_check.markets` | `['UK']` | markets the check applies to |
| `sponsor_check.files_dir` | `''` | where the register copy and caches are kept: a folder under ~/.n8n-files (private/configure_workflow.mjs fills it). Blank = nothing saved |
| `sponsor_check.max_age_days` | `7` | a register copy older than this is flagged in Holds, Runs and the Dashboard |
| `sponsor_check.min_rows` | `50000` | a download with fewer rows is not trusted (the saved copy is used) |
| `sponsor_check.confirmed` | `{}` | your confirmed names: brand -> register name ('' = not a sponsor). private/configure_workflow.mjs fills it |
| `sponsor_check.ch_names` | `{}` | register name -> its name on Companies House, when they differ ("Bluecore UK Ltd" is "Bluecore United Kingdom Limited"). Filled the same way |
| `sponsor_check.use_shortlist` | `true` | sponsor_shortlist.json in files_dir: your Tier A names (confirmed) and its Companies House results (Step 4) |
| `sponsor_check.companies_house` | `{ enabled: false, max_lookups: 60, recheck_days: 30, not_fou...` | a name not found is tried again after 7 days |
| `recheck_after_days` | `14` | Researched / Contacted / Applied companies are researched again after this many days |
| `blocked_recheck_days` | `7` | a Google only target whose site blocks the agent (Careers Board says blocked, bot check, 403 or sign-in) is searched again after this many days |
| `research_load` | `{ board_quiet_skip: true, source_rows_recheck: false }` |  |
| `max_years_required` | `3` | postings asking for more years are skipped (playbook: apply to 1 to 3 years) |
| `senior_no_years_points` | `10` | seniority points (of 25) for a senior title when the posting states no years (and Tier B at most) |
| `product_no_years_points` | `10` | seniority points for a plain "product manager" title when the posting states no years |
| `tool_tags` | `['Salesforce', 'HubSpot', 'Databricks', 'Snowflake', 'Clay',...` |  |
| `favoured_sectors` | `['SaaS', 'fintech', 'payments', 'AI', 'data', 'tech', 'e-com...` |  |
| `languages_spoken` | `['English']` | a posting that requires another language is held (add any others you speak) |
| `languages_watch` | `['Arabic', 'French', 'German', 'Dutch', 'Spanish', 'Italian'...` |  |
| `trust_updated_dates` | `false` | ATS "updated" dates are not posting dates: hold as date unknown |
| `trust_first_seen_dates` | `false` | boards with no posting date (Pinpoint): "first seen by the agent" is not a posting date, so the role is held as date unknown |
| `trust_search_result_dates` | `true` | Google result dates (Serper fallback) count as posting dates |
| `max_verification_age_days` | `180` | Hunter verification older than this = not verified |
| `fit_adjust.tier_a_min` | `85` | an adjusted fit under this is Tier B at most |
| `fit_adjust.not_pick_below` | `75` | a Shortlisted row adjusted under this gets "Not a pick <date>: fit adjusted (...)" |
| `fit_adjust.nl_unchecked` | `-15` | Netherlands: the employer's IND sponsor status not known (register unreachable) or unclear |
| `fit_adjust.ie_floor_eur` | `40904` | Ireland: Critical Skills minimum a year; a stated salary under it is held |
| `fit_adjust.ie_no_salary` | `-5` | Ireland: no salary stated |
| `fit_adjust.senior` | `-15` | a senior word in the title, or 5+ years asked |
| `fit_adjust.years4` | `-8` | 4 years asked |
| `fit_adjust.senior_words` | `['senior', 'lead', 'manager', 'head', 'principal', 'staff']` | Sr, Snr and Mgr are read as these (expandAbbr); "Staff" is a senior level (6 Dec 2026) |
| `fit_adjust.junior_manager` | `['account manager', 'key account manager', 'national account...` | not a senior manager title |
| `fit_adjust.gap` | `-10, gap_max: -20` | each core requirement you lack (answer bank 12b), at most -20 in all |
| `fit_adjust.eng` | `-20` | a pure software or data engineering role whose main stack you lack |
| `tiers` | `{ A: 70, B: 60 }` | fit >= A -> Tier A; >= B -> Tier B; else Skip (playbook: under 60 = Skip) |
| `model_min` | `{ A: 30, B: 20 }` |  |

### Target Companies: which rows a run takes, by Status

| Setting | Value | What it does |
|---|---|---|
| `targets.first` | `['To research', '']` | researched first (a blank Status counts as To research) |
| `targets.recheck` | `['Researched', 'Contacted', 'Applied']` | again once Last Researched is older than recheck_after_days |
| `targets.never` | `['Parked', 'Not a fit']` | Not a fit (agencies and the like) is never researched |
| `targets.after_research` | `'Researched'` | what a To research row becomes after the agent researched it |
| `targets.add_discovered` | `true` | companies found by discovery are added as new rows |
| `targets.max_added_per_run` | `10` | new rows per run (the rest are listed in Holds) |
| `skip_company_statuses` | `['Rejected', 'Withdrawn']` |  |
| `skip_company_days` | `90` |  |
| `set_status` | `{ statuses: ['Shortlisted', 'Applied', 'Outreach Sent', 'Rep...` |  |
| `closed_statuses` | `['Rejected', 'Ghosted', 'Withdrawn', 'Expired', 'Not accepti...` | the agent writes only Expired now; 'Not accepting applications' stays so old values still count as closed |
| `active_roles_per_company` | `1` |  |
| `company_aliases` | `{ 'amazon web services': 'Amazon', 'aws': 'Amazon', 'amazon ...` |  |
| `company_place_words` | `['uk', 'united kingdom', 'ireland', 'uae', 'ksa', 'saudi ara...` |  |
| `dup_check` | `{ enabled: true, days: 14, text_min: 0.9 }` |  |
| `apply_by` | `{ soon_days: 7, close_on_date: true }` | the posting's closing date (Apply By): Notes 'closing soon' within soon_days, first among equal picks; on the date a Shortlisted row is closed without reading the posting |
| `apply_link_check` | | the Apply link's host against the company's Website Domain; a flag is a Notes line "check the apply link: ...", never a drop |
| `apply_link_check.test_labels` | `['staging', 'stage', 'stg', 'test', 'testing', 'dev', 'uat',...` | a host part equal to one of these |
| `dream_targets` | `[]` | companies that may have dream_active_roles (private/configure_workflow.mjs fills it) |
| `dream_active_roles` | `2` |  |

### How the agent fills your Pipeline and Outreach columns

| Setting | Value | What it does |
|---|---|---|
| `pipeline_values.cv_version` | `{ A: 'Tailored', B: 'track' }` | 'track' = the master CV of the role's track (BA, GTM, STRAT, SALES, PRODUCT; a product analyst uses BA: cv_master_by_title) |
| `pipeline_values.markets` | `['UAE', 'Saudi Arabia', 'Qatar', 'Oman', 'Remote', 'Netherla...` | anything else = Other |

### Daily picks (Batch E, apply-v1): each run marks the best Shortlisted, not-applied Pipeline rows in Next Action as

| Setting | Value | What it does |
|---|---|---|
| `daily_picks.gulf_sales_share` | `0.33` | about 1 in 3 UAE, Saudi Arabia and Qatar candidates are AM / KAM / AE / BD roles (never SDR/BDR) when enough qualify |
| `daily_picks.abroad_boost` | `3` | ranking points (never the Fit Score) for a Gulf employer that clearly hires from abroad (relocation, visa, multinational, group, VC-backed) |
| `daily_picks.target` | `15` | used when the Dashboard cell is blank or not a whole number from 1 to 30 |
| `daily_picks.candidate_extra` | `0.5` | candidates = target + 50% (23 for 15) |
| `daily_picks.provisional_prefix` | `'PICK'` | the run's mark until the planner's review; the fix task turns final ones into APPLY TODAY |
| `daily_picks.tailor_top_n` | `10` | the first 10 of the planner's final list get a tailored CV; ranks 11+ the master send copy (approved 2 Dec) |
| `daily_picks.picks` | `15` | kept for older readers: the target when nothing else is known |
| `daily_picks.backups` | `0` | no backups any more (the candidate list covers them) |
| `daily_picks.pack_ranks` | `0` | the run writes no Pack lines; the pack task builds packs for the planner's final list only |
| `daily_picks.company_limit` | `{ max: 2, days: 30 }` | at most 2 applications to one company in 30 days (Applied Date + today's list); dream targets exempt |
| `daily_picks.fresh_bands` | `[2, 4, 7]` | within tier and fit band, posted 0-2 days first, then 3-4, then 5-7 |
| `daily_picks.older_fill` | `{ enabled: true, min_days: 8, max_days: 21 }` | when picks are short after the top-up, open roles first published 8-21 days ago that pass every other check, below fresh roles; Notes 'older posting (<n> days)' |
| `daily_picks.fill_min_fit` | `80` | fewer than picks + backups rows at min_fit: the rest come from Tier A rows at fit fill_min_fit..min_fit-1, same order |
| `daily_picks.tier` | `'A'` | only this tier |
| `daily_picks.min_fit` | `85` | Fit Score at least this |
| `daily_picks.high_fit` | `90` | fit 90+ ranks before 85-89 |
| `daily_picks.max_age_days` | `7` | posted (Posted Date, else Date Added) within this many days |
| `daily_picks.first_tracks` | `['GTM', 'BA']` | these before STRAT and PRODUCT; SALES (the last track_priority entry) always last |
| `daily_picks.uk_sponsor_yes` | `true` | a UK role only when its Target Companies row says Hires Expats / Sponsors? = Yes |
| `daily_picks.prefix` | `'APPLY TODAY'` | the conditional formatting looks for this |
| `daily_picks.pack_root` | `'private/Applications'` | Notes line "Pack: <pack_root>/<date>/<Company>_<Role>/" |
| `daily_picks.jd_chars` | `20000` | job text kept for the pack task (picks_<date>.json in files_dir, live runs only) |
| `daily_picks.need_text` | `true` | a row whose job text the agent never had (not scored this run, not in pick_texts.json) is not marked |
| `daily_picks.jd_min_chars` | `600` | a pick's text shorter than this is marked jd_short: the pack task reads the job page again |
| `daily_picks.jd_keep_days` | `30` | pick_texts.json in files_dir keeps each pick's job text this long (picks carried over from earlier runs) |

### Top-up (2 Dec 2026, C3): when the carry-over pool and this run's expected new candidates fall short of the candidate list,

| Setting | Value | What it does |
|---|---|---|
| `topup.rounds` | `2, rounds_big: 3` | at most 2 rounds (3 when the target is 20 or more) |
| `topup.minutes` | `30, minutes_big: 45` | top-up companies are left for the next run once the run has gone normal_minutes + this |
| `topup.normal_minutes` | `50` | how long a normal run takes before the top-up companies start (07:43 -> about 08:35) |
| `topup.companies_per_round` | `8` | deferred companies added per round |
| `topup.roles_per_round` | `8` | extra waiting source roles scored per round (6 -> 8 on 14 Dec, night B3) |
| `topup.yield_per_company` | `0.3` | expected new candidates per researched company (for deciding the rounds) |
| `topup.yield_per_role` | `0.4` | expected new candidates per scored source role |
| `topup.safety` | `1.25` | rounds go on until the estimate reaches the need x this (the estimate said 24, the run found 19) |

### Evening backlog run (2 Dec 2026, Part G): 20:13 through the Run link with kind=backlog, for 7 days

| Setting | Value | What it does |
|---|---|---|
| `backlog_run` | `{ until: '2026-12-13', overdue_below: 20 }` |  |
| `backlog_warn_days` | `5` | the summary warns when backlog_never stays above 0 this many runs in a row |

### Open check: before picks, each run re-reads the postings of open Pipeline rows: APPLY TODAY rows

| Setting | Value | What it does |
|---|---|---|
| `open_check.li_fail_close_hours` | `48` | a LinkedIn-only row is closed after a second failed load at least this many hours after the first (or on closed wording) |
| `open_check.max_linkedin` | `5` | LinkedIn job pages per run for this check (counted in the day's job_pages); the first 429 stops LinkedIn for the day (11 Dec 2026: 5, was 10) |
| `open_check.linkedin_max_group` | `0` | LinkedIn pages only for picks (0; candidates were 1); the planner's morning check reads every LinkedIn row |
| `open_check.skip_li_after_block` | `true` | a day after LinkedIn blocked its first request, no LinkedIn job pages here (company pages only) |
| `open_check.max_pages` | `12` | company or job-system pages per run (picks and pick candidates only) |
| `open_check.fallback_pages` | `20` | once LinkedIn stops at a wall, up to this many more rows are checked on the company's own posting |
| `open_check.pause_ms` | `1500` | between two company pages |
| `open_check.time_s` | `210` | the whole check stops after this many seconds (210 since 20 Nov 2026, for linkedin_gap_s) |
| `open_check.linkedin_gap_s` | `12` | at least this many seconds between two LinkedIn job pages in this check (it runs after the daily search) |
| `open_check.linkedin_phrases` | `['No longer accepting applications', 'Not currently acceptin...` | 3 Dec: LinkedIn's second wording // on a LinkedIn job page: Expired |

### Inbox tracking (Batch E3, apply-v1): every Outlook folder, read only (nothing is moved, marked or deleted)

| Setting | Value | What it does |
|---|---|---|
| `inbox.write` | `true` | on since 18 Nov 2026; false = preview only (also for the Outreach sync below) |
| `inbox.propose_status` | `true` | a rejection or interview email is a proposal (inbox_<date>.json, the summary email) the planner confirms through the set-status link; confirmations (Applied) stay automatic |
| `inbox.days` | `2` | mail received in the last N days (each change is made once; repeats are skipped) |
| `inbox.catchup_max_days` | `14` | after a pause or failed runs, read back to the last live run, at most this many days |
| `inbox.max_list` | `250` | messages listed per run |
| `inbox.max_read` | `40` | candidate messages read in full per run |
| `inbox.park_days` | `90` | a rejection parks the company this long, then it goes back to To research |
| `inbox.update_subject` | `'your application to' }` | LinkedIn's "Your application to <Role> at <Company>" updates (a rejection) are read too |
| `inbox.linkedin_social` | `{ senders: ['invitations@linkedin.com', 'messages-noreply@li...` | 4 Dec: "<Name> just messaged you" comes from the digest sender |
| `inbox.phrases` | | checked in this order on the subject and text; the first that matches decides |
| `inbox.phrases.offer` | `['offer letter', 'pleased to offer you', 'delighted to offer...` | only in a sentence that is not conditional; a confirmation subject wins |
| `inbox.phrases.rejection_patterns` | `['\\bnot\\b[^.!?]{0,40}\\bmove forward\\b']` | "not ... move forward" in one sentence |

### Outlook drafts (Batch E4, apply-v1): an Outreach row with a verified email (Email Status valid), Channel Email, an email

| Setting | Value | What it does |
|---|---|---|
| `outlook_drafts.write` | `true` | on since 18 Nov 2026; false = preview only |
| `outlook_drafts.max_per_run` | `10` | drafts created per run at most |
| `outlook_drafts.draft_statuses` | `['Shortlisted', 'Applied']` | only when the linked Pipeline row has one of these Statuses (not Expired, Withdrawn, Rejected, Ghosted) |
| `outlook_drafts.mark` | `'In Outlook drafts'` | the Notes line (with the date); a row with it is never drafted again |

### Morning summary email (Batch E5, apply-v1): one email after each live run (a short one if the run fails), from your

| Setting | Value | What it does |
|---|---|---|
| `summary_email.enabled` | `false` | on once Mail.Send is added and the user says so |
| `summary_email.to` | `''` | your own address (private; never in the repo) |
| `summary_email.max_new_rows` | `15` | new Pipeline rows listed in full |
| `outreach_sync` | `{ enabled: true }` |  |
| `readme` | `{ markets: ['UK'] }` |  |
| `draft_tiers` | `['A']` | tiers that get an outreach draft (playbook: Tier A = CV + message; add 'B' to draft for both) |

### Markets: priority order, location words, Serper country code, sponsorship need

| Setting | Value | What it does |
|---|---|---|
| `low_pay` | `{ enabled: true, share: 0.5` |  |
| `market_priority` | `[['UAE'], ['Saudi Arabia'], ['UK'], ['Ireland'], ['Qatar'], ...` | Other: a remote role limited to a place outside these (kept, last) |

### Remote: Remote means a role you can do from home_country: remote from anywhere, EMEA or your region

| Setting | Value | What it does |
|---|---|---|
| `home_country` | `''` | your country (/setup asks): a remote role is Remote only when it can be done from here |
| `time_zone` | `'Europe/London'` | the workflow's time zone (n8n settings): Runs dates are written in it |
| `remote_ok_words` | `['anywhere', 'worldwide', 'global', 'globally', 'emea', 'men...` |  |
| `remote_ok_limits` | `['US time zones']` |  |
| `us_place_words` | `['alabama', 'alaska', 'arizona', 'arkansas', 'california', '...` |  |
| `vie_patterns` | `[['\\bV\\.\\s?I\\.\\s?E\\b\\.?', 'i'], ['(?<![A-Za-z])VIE(?!...` |  |
| `vie_reason` | `'V.I.E.: usually EU citizens only'` |  |
| `clearance_negations` | `'\\b(?:no\|not\|without\|never\|nor)\\b[^.;]{0,40}$'` |  |
| `residence_check.eu_markets` | `['Netherlands', 'Ireland']` | "EU citizens only" also counts in every other market |
| `client_placement` | `['\\bjoin(?:ing)?\\s+a\\s+(?:leading\|global\|major\|top[- ]...` |  |
| `client_placement_exempt` | `['Accenture', 'EY', 'Ernst & Young', 'EY-Parthenon', 'McKins...` |  |
| `other_places` | `['egypt', 'cairo', 'alexandria', 'giza', 'jordan', 'amman', ...` |  |
| `remote_filler_words` | `['remote', 'remotely', 'fully', 'full', 'time', 'part', 'fir...` |  |

### Tracks: a posting title must contain one of these words (whole words; the code decides the track)

| Setting | Value | What it does |
|---|---|---|
| `title_track_first` | `[['sales strategy', 'GTM'], ['account executive', 'SALES']]` | business systems analyst no longer targeted |
| `track_priority` | `['GTM', 'BA', 'STRAT', 'PRODUCT', 'SALES']` |  |
| `sdr_bdr_words` | `['sales development', 'business development representative',...` |  |
| `sales_cap` | `{ one_in: 3, min: 1 }` |  |
| `sales_track_markets` | `['UAE', 'Saudi Arabia', 'Qatar']` |  |
| `product_manager_dream_only` | `{ words: ['product manager'], keep: ['associate product mana...` |  |
| `admin_hold` | `{ words: ['administrator', 'admin', 'administrative', 'admin...` |  |
| `uk_salary_check` | `{ new_entrant: 33400, general: 41700 }` |  |
| `uk_job_code.enabled` | `false` | true: UK roles must look sponsorable for a new Skilled Worker applicant (see the comment above) |
| `uk_job_code.new_entrant` | `false` | the candidate qualifies for new-entrant rates: a code's minimum is its new-entrant rate |
| `uk_job_code.core_lane` | | first choice: automation and GTM engineering |
| `uk_job_code.core_lane.codes` | `['2134', '2139', '2133']` | 2133 counts as core only from a core title |
| `uk_job_code.tsl_lane` | `true` | Data Analyst 3544 and 3133 (Temporary Shortage List) |
| `uk_job_code.tsl_daily_max` | `4` | at most 4 of the daily picks |
| `uk_job_code.uk_finance_lane` | `true` | 2422: credit risk, credit and commercial finance analyst only |
| `uk_job_code.uk_sales_lane` | `true` | Account Manager, Key Account Manager, Business Development Manager (3556) only |
| `uk_job_code.sales_daily_max` | `2` | ranked last |
| `uk_job_code.borderline_in_picks` | `0` | a Borderline role never counts in the daily picks |
| `uk_job_code.borderline_list_max` | `3` | shown in today.md for your own call |
| `uk_job_code.likely_min` | `0.7` | 14 Dec: a first-check confidence under this is named in the note (never blocks) |
| `uk_job_code.strict_min` | `0.8` | core or mixed titles, a 3556 role, or a title whose ONS index entry is RQF 3-5 |
| `uk_job_code.share_min` | `50` | 14 Dec: a share of duties under this is named in the note (never blocks) |
| `uk_job_code.second_check` | `true` | the independent second check (another model) before a UK role can be a pick |
| `uk_job_code.second_check_min_fit` | `80` | ... for roles that could be picks (fit at least this), and always when the first check's code does not clear (14 Dec) |
| `uk_job_code.pay_floor` | `33400` | the general new-entrant salary floor (GBP a year, basic pay only) |
| `uk_job_code.salary_minimum_note` | `true` | the pay notes replace uk_salary_check's two lines for UK roles with a code |
| `uk_pay.soc_by_track` | `{ GTM: '3549', BA: '2431', STRAT: '2431', PRODUCT: '2132', S...` | when no title rule matches |
| `uk_pay.own_min_postings` | `10` | add the agent's own figure when at least this many postings back it |
| `uk_pay.own_days` | `90` | ... from postings it collected in this many days (same track, UK) |
| `junior_product_titles` | `['associate product manager', 'apm', 'junior product manager...` |  |
| `track_fit_adds` | `{ GTM: ['SALES'] }` |  |
| `cv_master_by_title` | `{ PRODUCT: { 'product analyst': 'BA' } }` |  |
| `proof_track` | `{}` |  |
| `agencies.mass_posting_min` | `3` | the same title and near-identical text from this many companies or places in one run = 'agency mass posting' (a Notes flag) |
| `agencies.name_patterns` | `['\\bconsultants?\\s+in\\s+[A-Za-z]']` | "... Consultants in Delhi" |
| `agencies.not_names` | `['Visa']` | Visa the payments company (alone, or with company or place words only) is never an agency |
| `contact_title_words` | `['analyst', 'manager', 'head', 'director', 'lead', 'leader',...` |  |
| `contact_exclude_titles` | `['sales associate', 'boutique', 'store', 'stores', 'cashier'...` |  |
| `contact_order` | `{ second_contact: true, recruiter_first_markets: ['UAE', 'Sa...` |  |
| `contact_any_team` | `['founder', 'co-founder', 'cofounder', 'ceo', 'chief executi...` |  |
| `contact_never_role_words` | `{ engineering: ['engineer', 'engineering', 'developer', 'tec...` |  |
| `contact_team_ok` | `{ sales_development: ['new_business'], account_management: [...` |  |
| `contact_team_by_track` | `{ BA: 'analytics', GTM: 'revops', STRAT: 'strategy', SALES: ...` |  |
| `track_names` | `{ BA: 'Business Analyst', GTM: 'GTM Engineer / RevOps', STRA...` | used in drafts |
| `exclude_title_keywords` | `['intern', 'internship', 'trainee', 'graduate program', 'gra...` |  |
| `exclude_intake_year` | `true` | a title naming a future year ("Technical Consultant 2027") is a graduate or intake scheme: dropped // business development leader, team leader, practice leader: like head and director |
| `engineer_titles_ok` | `['gtm engineer', 'go to market engineer', 'go to market gtm ...` |  |
| `automation_not_gtm` | `['test', 'testing', 'qa', 'quality', 'sdet', 'plc', 'scada',...` |  |
| `consulting_skip_words` | `['tax', 'audit', 'assurance', 'sap', 'soc', 'cyber', 'cybers...` | 27 Nov pm2: GRC titles |
| `gtm_ai_words` | `['ai automation', 'ai operations', 'ai implementation', 'ai ...` |  |
| `listing_page_patterns` | `['\\bjobs\\s+(in\|at\|for\|near)\\b', '\\bjobs\\s*(\\(\|$)',...` |  |
| `listing_link_patterns` | `['/q-[^/]*-jobs\\.html', '-jobs-in-', '/jobs-in/', '/jobs/se...` |  |
| `listing_link_job_id` | `'(jid-\|[-_/=])\\d{5,}'` |  |
| `exclude_title_exceptions` | `['associate product manager', 'apm']` |  |

### Eligibility blockers (keyword rules; these skip without an LLM call)

| Setting | Value | What it does |
|---|---|---|

### Persona ladder: who to look for, per track, in order

| Setting | Value | What it does |
|---|---|---|
| `persona_ladder.founder` | `['Founder', 'Co-Founder', 'CEO']` | used only for Target Companies rows with Startup = Y |
| `ladder_search_groups` | `[['hiring_manager', 'team_lead'], ['recruiter', 'founder']]` |  |
| `contact_check_pass` | `['Verified', 'Likely']` | contact_check prefixes that allow the email channel |

### People named in the posting ("Your recruiter: Jane Doe", or a linkedin

| Setting | Value | What it does |
|---|---|---|
| `read_posting_contacts` | `true` |  |
| `read_linkedin_pages` | `true` |  |
| `posting_contact_stopwords` | `['us', 'our team', 'human resources', 'talent acquisition', ...` |  |

### Hunter fallback: a Tier A role where Google found nobody

| Setting | Value | What it does |
|---|---|---|
| `hunter_domain_search.daily_cap` | `1` | roles per run |
| `hunter_domain_search.limit` | `2` | people per search (credits) |

### Discovery: a daily keyword search per market across job boards (through Google, via Serper)

| Setting | Value | What it does |
|---|---|---|
| `discovery.max_companies_per_run` | `3` | new companies taken from discovery each run (within daily_company_cap; your own companies come first on a tie) |
| `discovery.recency` | `'qdr:m'` | Google results from the past month; the board's own posting date then decides freshness (freshness_days) |
| `discovery.tech_tilt_words` | `['AI-native', 'SaaS', 'fintech', 'tech', 'AI', 'payments']` | AI-native first |
| `discovery.cut_order` | `['Market Intelligence', 'Automation Specialist', 'GTM Analys...` | the new titles are cut first; Business Analyst last; GTM Engineer and Revenue Operations never |
| `sources.alert_full_chars` | `600` | an alert email card with at least this much text gives the role its posting text |
| `sources.max_postings` | `250` | roles passed on to Intake per run after every filter, newest first (120 since 5 Dec 2026; 250 since 14 Dec, the user) |
| `sources.waiting_max` | `400` | 300 -> 400 so a full max_postings day fits; C3: roles kept in the waiting list (not scored today, or past max_postings); each comes back while within freshness_days |
| `sources.alerts.folder_id` | `''` | your Outlook "Job Alerts" folder (private/configure_workflow.mjs fills it); the search covers every folder too |
| `sources.alerts.days` | `3` | emails read back this many days; each email is used once (its ID is kept for 14 days) |
| `sources.alerts.catchup_days` | `7` | a sender skipped by the Market Focus is read back this many days on its first run after (each email still used once) |
| `sources.alerts.max_emails` | `60` | emails read per run, newest first |
| `sources.alerts.max_pages` | `30` | job pages read per run on Bayt, Naukrigulf, GulfTalent and Indeed (a block stops that site for the run) |
| `sources.linkedin.search` | `true` | the daily public job search (past 24 hours, top titles per market) |
| `sources.linkedin.search_pages` | `12` | search page loads a day |
| `sources.linkedin.min_gap_min` | `15` | no LinkedIn page within this many minutes of this Mac's last LinkedIn request (a Run Now soon after the morning run skips LinkedIn) |
| `sources.linkedin.skip_search_apify` | `100` | no LinkedIn search on a run where Apify's LinkedIn search already returned this many roles (0 = off) |
| `sources.linkedin.block_days` | `2` | no LinkedIn search on a day after LinkedIn blocked its first request this many days running (0 = off) |
| `sources.linkedin.job_pages` | `20` | job pages read a day (roles no source has a description for), best-ranked roles first |
| `sources.linkedin.pause_s` | `[4, 11]` | a random pause between two LinkedIn pages |
| `sources.apify.stop_usd` | `9.00` | every Apify run stops when the month's usage reaches this |
| `sources.apify.company_search` | `{ enabled: true, max_jobs: 120, hours: 24, names_per_url: 10...` | 120 jobs, 100 names |
| `sources.apify.details` | `{ actor: 'blueskyscraper~linkedin-job-details-scraper', acto...` | 25 a run since 5 Dec 2026 |
| `sources.apify.indeed` | `{ actor: 'blackfalcondata~indeed-scraper', actor_id: 'CKxgUm...` | at most 12 searches a run (25 in one run gave 0 roles); a longer list goes round by day |
| `sources.jsearch.per_day` | `6` | six a day (five UK searches and one Gulf search; 6 x 30 stays under month_cap) |
| `sources.jsearch.month_cap` | `190` | no request once this many were made this month (a margin under 200) |
| `sources.jsearch.searches` | | one request each a day; each takes the next title of its list in turn |
| `sources.history_runs` | `14, zero_streak: 3, zero_avg_min: 5, low_share: 0.25, min_hi...` | each source against its last 14 runs (0 three runs in a row after averaging 5+, or under 25% of its median) // weekly sources: broken only after weekly_days with no roles (19 Nov 2026) |

### Outreach templates (your playbook): the model follows the one for the contact's type and replaces the

| Setting | Value | What it does |
|---|---|---|

### Outreach templates by contact kind (5 Dec 2026, the user approved 4 Dec; private/Applications/outreach_templates

| Setting | Value | What it does |
|---|---|---|

### Template fallback: when the model's note stays over the limit, code writes it as

| Setting | Value | What it does |
|---|---|---|

### Workbook views (6 Dec 2026)

| Setting | Value | What it does |
|---|---|---|
| `workbook_views.dashboard_runs` | `{ enabled: true, sheet: 'Dashboard', blocks: [` | each cell: a Runs column, or [column, text with {v}] |

### Holds archive

| Setting | Value | What it does |
|---|---|---|
| `holds_archive` | `{ enabled: true, weekly_day: 1, keep_days: 30, alumni_days: ...` |  |

### Follow-up drafts (C1)

| Setting | Value | What it does |
|---|---|---|
| `follow_up.template_no_role` | `"Hi [Name], thanks for connecting. [Proof] [Ask]"` | a row with no Linked Pipeline ID |

### Follow-ups due and the Log outreach link: GET localhost:5681/followups-due and /log-outreach

| Setting | Value | What it does |
|---|---|---|
| `followups` | `{ open_statuses: ['Applied', 'Outreach Sent'], next_days: 7,...` |  |
| `first_ask` | `'What does the team value most in the role?', follow_ask: 'W...` | templates 2 and 7 |

### Alumni contacts (C3)

| Setting | Value | What it does |
|---|---|---|
| `alumni.schools.alumni_page` | `'https:` | www.linkedin.com/school/example-university/people/' }, |

### A/B test of the ask, per template (the variant is fixed per company for the whole round)

| Setting | Value | What it does |
|---|---|---|
| `limits` | `{ linkedin_note_max_chars: 300, linkedin_note_target_chars: ...` |  |
| `autofill` | `{ enabled: true, max_per_run: 5 }` |  |
| `inmail` | `{ tiers: ['A'], subject_max_chars: 200, body_words: 120, bod...` |  |
| `currency` | `{ 'UAE': 'AED', 'Qatar': 'QAR', 'Saudi Arabia': 'SAR', 'Oman...` |  |

### Your profile

| Setting | Value | What it does |
|---|---|---|
| `sender_first_name` | `'Alex'` |  |
| `profile_names` | `['Example Corp', 'Example University']` |  |
| `relocation_markets` | `['UAE', 'Saudi Arabia']` |  |
| `drafts_no_home_markets` | `['UK', 'Ireland', 'Netherlands']` |  |
| `drafts_home_words` | `[]` |  |
| `market_phrases` | `{ Oman: 'Oman', UAE: 'the UAE', UK: 'the UK', Netherlands: '...` |  |

### Careers sites: company job systems read directly, free, with no login, key or bot-check workaround

| Setting | Value | What it does |
|---|---|---|
| `careers_sites.page_size` | `20` | postings per request (small pages) |
| `careers_sites.max_pages` | `5` | requests per country per site, per check |
| `careers_sites.max_details` | `10` | job pages read per company in research (titles on your tracks first) |
| `careers_sites.list_pages` | `15` | a listing page of a group site (Careers Board with a path): pages read at most |
| `careers_sites.first_seen_keep_days` | `90` | a careers site with no posting dates: how long the daily check remembers the day it first saw each posting |
| `careers_sites.board_check_details` | `4` | job pages read per site in the daily board check (new titles on your tracks with no date in the list) |
| `careers_sites.own_site_links` | `400` | job links taken from an own site's sitemap or careers page |
| `careers_sites.pause_ms` | `800` | between two requests to the same site |
| `careers_sites.proxy` | `''` | tests only: every careers-site request goes to <proxy>/<host>/<path> |
| `browser_reader.max_age_hours` | `20` | browser_jobs.json older than this is not used (the sites count as not read that day) |
| `browser_reader.pause_ms` | `2500` | between two pages (plus a random part up to the same again) |
| `browser_reader.site_timeout_s` | `60` | one site's list page |
| `browser_reader.total_time_s` | `600` | the whole browser run; sites left after this are read the next day |
| `browser_reader.details` | `4` | job pages opened per site (titles on your tracks, in your markets) |

### Endpoints (change only for testing against a mock server)

| Setting | Value | What it does |
|---|---|---|
| `endpoints.graph` | `'https:` | graph.microsoft.com/v1.0', // Microsoft Graph: the control table on the Dashboard |
| `endpoints.n8n_api` | `'http:` | localhost:5678/api/v1', // this n8n's own API: the run guard asks it which runs are going |
| `endpoints.sponsor_register` | `'https:` | www.gov.uk/api/content/government/publications/register-of-licensed-sponsors-workers', // the page's data: its CSV link and date |
| `endpoints.nl_register` | `'https:` | ind.nl/en/public-register-recognised-sponsors/public-register-regular-labour-and-highly-skilled-migrants', // the IND register page (a table of names and KVK numbers) |
| `endpoints.companies_house` | `'https:` | api.company-information.service.gov.uk', |
| `endpoints.greenhouse` | `'https:` | boards-api.greenhouse.io/v1/boards', |
| `endpoints.lever` | `'https:` | api.lever.co/v0/postings', |
| `endpoints.ashby` | `'https:` | api.ashbyhq.com/posting-api/job-board', |
| `endpoints.serper` | `'https:` | google.serper.dev', |
| `endpoints.hunter` | `'https:` | api.hunter.io/v2', |
| `endpoints.workable` | `'https:` | apply.workable.com/api/v1/widget/accounts', |
| `endpoints.linkedin_jobs` | `'https:` | www.linkedin.com/jobs/view', |
| `endpoints.smartrecruiters` | `'https:` | api.smartrecruiters.com/v1/companies', |
| `endpoints.pinpoint` | `'https:` | {slug}.pinpointhq.com/postings.json', // {slug} = the board name, e.g. kestrelpay |
| `endpoints.apify` | `'https:` | api.apify.com/v2', // Apify (LinkedIn and Indeed scrapers) |
| `endpoints.jsearch` | `'https:` | jsearch.p.rapidapi.com', // JSearch (RapidAPI) |
| `endpoints.linkedin_search` | `'https:` | www.linkedin.com/jobs/search' // LinkedIn's public job search (logged out) |
| `ats_guess_slugs` | `true` | try public job boards with a slug guessed from the domain |
| `ats_guess_boards` | `['greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiter...` |  |

### ------------- derived values (no need to edit) ----------------

| Setting | Value | What it does |
|---|---|---|
