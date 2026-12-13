// ==========================================================================
// CONFIG: edit the values below. Every other node reads them from here.
// Regular expressions are written as strings (case-insensitive).
// ==========================================================================
const mode = String(($input.first() && $input.first().json && $input.first().json.mode) || 'live');

const C = {
  // --- Your Job Search Tracker: an Excel workbook on OneDrive, prepared with tools/upgrade_tracker.py.
  //     The workbook ID is the part after resid= in the file's OneDrive link (e.g. 8F2A1B3C4D5E6F70!123).
  excel_workbook_id: '',
  // A second workbook for dry runs, made from sample-data/job_search_tracker_template.xlsx. Dry runs read
  // your workbook and write only here. Blank = dry runs write nothing (results stay in the n8n execution).
  test_workbook_id: '',
  workbook: {                     // tab and table names, as tools/upgrade_tracker.py makes them
    targets:     { sheet: 'Target Companies', table: 'TargetsTbl' },
    pipeline:    { sheet: 'Pipeline', table: 'PipelineTbl' },
    outreach:    { sheet: 'Outreach', table: 'OutreachTbl' },
    holds:       { sheet: 'Holds', table: 'HoldsTbl' },
    runs:        { sheet: 'Runs', table: 'RunsTbl' },
    suppression: { sheet: 'Suppression', table: 'SuppressionTbl' },
    control:     { sheet: 'Dashboard', table: 'ControlTbl' }   // Agent On / Paused (the Run and Pause buttons)
  },

  // --- Run mode. The active workflow's daily schedule, the catch-up job and the "Run agent now" link run
  //     live. Any run started in the editor ("Execute workflow", from either trigger) is a dry run (no Hunter
  //     calls; writes to the test workbook) unless manual_runs_live is true.
  manual_runs_live: false,
  // The "Run agent now" link and the catch-up job send a private token; only its SHA-256 is kept here
  // (private/configure_workflow.mjs fills it). Blank = the link and the catch-up job are refused.
  run_link: { token_sha256: '' },
  run_guard: { runs_timeout_s: 60,
    light_after_hours: 6,
    // wall-clock limits, in minutes from the run's start (Date.now(), not a node timer: a node's timer pauses while
    // the Mac sleeps). A scheduled, catch-up or backlog run still in Read Runs (Graph) or Read Control past its limit stops with
    // no more Graph calls: Runs row "battery / asleep" (on battery) or "slow Graph" (on mains) with the minutes lost, kept in
    // pending_runs.jsonl for the next run to add, and the usual failure email. The Run button is never stopped this way.
    wall_limits_min: { read_runs: 5, read_control: 8 },
    // power_state.json in files_dir, written every minute by tools/catchup/run_awake.sh (pmset -g batt and the
    // System Capabilities flag: a dark wake has no graphics). A scheduled run that starts on battery without a full wake makes no
    // Graph call and hands over to the catch-up, which waits for a full wake until 12:00 and then starts it (or stops it, with
    // that Runs row and the failure email). A file older than power_fresh_min minutes is ignored.
    power_file: 'power_state.json', power_fresh_min: 10 },   // a scheduled or catch-up run starting less than this many hours after a full live run finished is a light run (no alerts, Apify, JSearch, LinkedIn search, discovery, company research or alumni searches; inbox, open check and picks still run). 0 = off   // the Runs table read gives up after this many seconds (3 tries); the run then stops cleanly

  // --- Models. Two provider slots, each with its own n8n credential ("Gemini" and "Groq").
  //     Any OpenAI-compatible endpoint can sit in either slot: change base_url + model and the
  //     key in that slot's credential. Examples:
  //       Gemini:  https://generativelanguage.googleapis.com/v1beta/openai   gemini-3.8-flash / gemini-3.1-flash-lite
  //       Groq:    https://api.groq.com/openai/v1                           openai/gpt-oss-120b
  //       OpenAI:  https://api.openai.com/v1                                (current mini model)
  //       Claude:  https://api.anthropic.com/v1                             claude-haiku-5-5
  //     Check each provider's current model list; free-tier limits are shown in AI Studio / the Groq console.
  llm: {
    providers: {
      // free tier about 20 requests a day; its replies were cut short because its thinking shares the answer
      // budget, so it gets a larger budget and low thinking, and daily_requests leaves it out once today's requests reach 18
      gemini: { base_url: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.8-flash', json_mode: true, seed: false, extra: { reasoning_effort: 'low' }, max_tokens: 12000, daily_requests: 18,
        quota_tz: 'America/Los_Angeles', quota_utc_offset_min: -480 },   // its free quota resets at midnight Pacific time; the 18 count from then
      // tpm: the free tier's tokens a minute (gpt-oss-120b: 8,000); each call waits its own estimated tokens' share of a
      // minute at pace (85%) of it, so a run stays under the limit. 0 = no pacing.
      groq:   { base_url: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', json_mode: true, seed: true, extra: { reasoning_effort: 'low' }, tpm: 8000, pace: 0.85 }
    },
    // Groq's free daily allowance (about 200,000 tokens a day for gpt-oss-120b; check the Groq console's limits page).
    // Groq's limits are per model and its day is the UTC day: the count is the main model's (this slot's)
    // tokens from each reply's usage (this run) plus the UTC day's earlier Runs rows (groq_tokens). Once the day's use
    // passes stop_scoring_at, no new company is scored: its roles wait in Holds as "Not scored today: model limit" and come
    // back next run; drafts for roles already scored still run (the reserve). The Dashboard warns past warn_share of allowance.
    daily_budget: { slot: 'groq', allowance: 200000, stop_scoring_at: 170000, warn_share: 0.5,
      company_reserve: 30000 },   // no new company is scored once the day's tokens reach stop_scoring_at minus this (room for pick re-scoring); deferred_by_budget
    // a 429 (rate limit) or an "overloaded" / 503 reply is retried on the same model after these waits (seconds), then the next model is tried
    retry_waits: [15, 30, 60],
    // Which slot each step uses, in order: the first is tried; on an error or invalid JSON the next one is tried.
    // Use a single slot (e.g. ['gemini']) to turn the fallback off.
    // Gemini's few free requests are kept for drafts; scoring and discovery use Groq only (a second Groq model is proposed)
    score: ['groq'],              // LLM call 1: rubric scores + contact pick (rule-following, structured JSON)
    draft: ['groq', 'gemini'],    // LLM call 2: LinkedIn note + email (B5: Groq first; Gemini is the fallback)
    fallback_timeout_s: 25,       // the draft step's Gemini call gives up after this many seconds, with no retry (a hang costs under a minute)
    uk_check: ['gemini'],         // the UK job code's independent second check (another model than scoring; Gemini's daily allowance)
    discover: ['groq'],           // discovery only: one call a day that turns Google results into title / company / location
    temperature_score: 0,         // scoring: no randomness, so the same posting gets the same points
    seed_score: 7,                // fixed seed for scoring, sent to slots with seed: true (Groq honours it on a best-effort basis)
    temperature_draft: 0.4,
    max_tokens_score: 4000,
    score_desc_chars: 6000,       // characters of each description sent for scoring (responsibilities and requirements: usefulText)
    max_tokens_draft: 1400
  },
  prompt_versions: { score: 'score-v53', outreach: 'outreach-v24' },  // bump when you edit a prompt or the scoring rules
  // learned examples for the scoring prompt, at most 8 one-line examples from your own decisions (planner
  // APPLY/SKIP reasons, roles applied to or left, outcomes). Filled privately by private/configure_workflow.mjs from
  // private/calibration/learned_examples.json, which private/calibrate.mjs refreshes on Sundays only when agreement improves and the
  // e2e tests pass. `version` (cal-N) is added to the score prompt version. Examples calibrate points; they never change a rule.
  calibration: { learned_examples: [], version: '', max_examples: 8 },

  // --- Caps (bounded daily batches, best candidates first)
  caps: {
    daily_company_cap: 20,        // companies researched per run (the daily schedule, the catch-up and the evening backlog run; 12 until 2 Dec 2026)
    run_now_company_cap: 20,      // the cap for a run you start with the Run button (Run ID "...-link")
    max_postings_per_company: 3,  // freshest matching postings scored per company (your Job Links always count)
    hunter_daily_cap: 4,          // unique contacts looked up in Hunter per run (free plan = 50 credits a month; 4 since 5 Dec 2026, the user)
    hunter_min_left: 5,           // no Hunter lookup once credits left are this many or fewer
    hunter_tiers: ['A'],          // tiers that get a Hunter lookup
    hunter_enrich: true,          // also run Hunter person enrichment (location check + phone, ~0.2 credit)
    hunter_enrich_without_email: true, // no email found: still enrich by LinkedIn handle to look for a phone number
    max_search_results: 20,       // LinkedIn results passed to the model
    pause_seconds: 8              // wait between companies (free-tier rate limits)
  },

  freshness_days: 7,              // a posting must be dated within this many days of the day it is added (your own Job Links excepted)
  new_posting_hours: 24,          // a posting this new gets "New (24h)" in Notes and ranks first in its tier
  // Daily board check: every run reads the public job boards of your companies (free, no Google search). A company with a new
  // matching role (within freshness_days) is researched in full that run, ahead of the queue and inside daily_company_cap.
  // A Shortlisted Pipeline row whose job ID its board no longer lists becomes Expired (the only status the agent changes).
  // --- Same-company sweep. Each morning's board check also reads the board or careers site of every
  //     company with a Pipeline row added or applied to in the last recent_days (not closed), and keeps its other on-track roles
  //     posted within days (not freshness_days), in your markets, whatever the one-active-role limit. They are researched and
  //     scored that run and added as Shortlisted with Notes "Same-company sweep: found via <company> (<Pipeline ID>)"; the picks'
  //     2-in-30-days rule still applies. A company with no known board: its Careers Page or careers.<domain> / <domain>/careers is
  //     read once to find one (at most discover_max a run; free, paced, a block is left alone).
  same_company_sweep: { enabled: true, recent_days: 14, days: 30, discover_max: 20 },   // discover_max: free careers-page reads a run for companies with no known board (newest rows first)
  board_check: {
    enabled: true,
    boards: ['greenhouse', 'ashby', 'lever', 'workable', 'pinpoint', 'smartrecruiters'],   // boards read every run (others stay on the normal research cycle).
    careers_sites: true,          // also read every company's own careers site (careers_sites readers)
    careers_parallel: 4,          // careers sites read at a time (each site is still paced on its own)
    careers_time_s: 200,          // no new careers site is started after this many seconds (n8n stops a Code node at 300 s)
    // Pinpoint (B7) gives no posting date: a posting is new on the day a check first sees it, and the first check of a board only records
    batch_size: 5,                // boards read at a time
    mark_expired: true,           // false = list expired rows in Holds only, never change Status
    // a company is researched for its new roles only when at least one could become a Pipeline row. Not usable: a title
    // asking for a language you don't speak, a senior title (senior, lead, head, ...), one of these words, or a US time
    // zone or region; and nothing at all when the company already has its active roles (one, or two for a dream target).
    unusable_title_words: ['enterprise', 'strategic accounts'],
    // ...except in a junior title: "Enterprise SDR", "Enterprise BDR" or "Enterprise Sales Development" stays usable
    junior_title_words: ['sdr', 'bdr', 'sales development', 'business development representative', 'business development associate', 'junior', 'graduate', 'associate', 'entry level', 'trainee'],
    us_time_words: ['amer', 'americas', 'north america', 'est', 'pst', 'cst', 'mst', 'eastern time', 'pacific time', 'central time', 'us time zone', 'us time zones', 'us hours']
  },
  // --- Netherlands sponsor check. Every run reads the IND "Public register regular
  //     labour and highly skilled migrants" (one page, updated monthly) and keeps the last good copy in sponsor_check.files_dir
  //     (saved only when the page's date changed). A Netherlands role at an employer not on the register is held ("NL: employer
  //     not an IND recognised sponsor"); unclear or not checked = fit_adjust.nl_unchecked. Names match like the UK check.
  nl_sponsor: {
    enabled: true,
    market: 'Netherlands',
    min_rows: 5000,               // a page with fewer rows is not trusted (the saved copy is used)
    max_age_days: 7,              // the saved copy is stale after this (Holds line, Runs nl_register, Dashboard warning)
    confirmed: {}                 // brand -> register name ('' = not a sponsor): private/nl_sponsor_confirmed.json (filled by private/configure_workflow.mjs)
  },
  // --- UK sponsor check. Every run downloads the GOV.UK Register of Licensed Sponsors (Workers) and keeps the last
  //     good copy in files_dir. A company counts as a sponsor ("Yes") when it is on the register for the Skilled Worker route
  //     with an A rating (A Premium and A SME+ count; B-rated sponsors cannot take on new hires) and Companies House shows it
  //     active. A UK role at a "No" company is held ("UK: not a licensed sponsor"); at a "Check" company it is held until you
  //     confirm its register name ("UK: sponsor unclear, confirm"). A posting that says it cannot sponsor is held too.
  sponsor_check: {
    enabled: true,
    markets: ['UK'],              // markets the check applies to
    files_dir: '',                // where the register copy and caches are kept: a folder under ~/.n8n-files (private/configure_workflow.mjs fills it). Blank = nothing saved
    max_age_days: 7,              // a register copy older than this is flagged in Holds, Runs and the Dashboard
    min_rows: 50000,              // a download with fewer rows is not trusted (the saved copy is used)
    confirmed: {},                // your confirmed names: brand -> register name ('' = not a sponsor). private/configure_workflow.mjs fills it
    ch_names: {},                 // register name -> its name on Companies House, when they differ ("Bluecore UK Ltd" is "Bluecore United Kingdom Limited"). Filled the same way
    use_shortlist: true,          // sponsor_shortlist.json in files_dir: your Tier A names (confirmed) and its Companies House results (Step 4)
    // a posting that says it cannot sponsor (held: "UK: no sponsorship")
    no_sponsorship_patterns: [
      '(no|not|unable\\s+to|cannot|can\'t|do\\s+not|don\'t|will\\s+not|won\'t|are\\s+not\\s+able\\s+to)\\s+(currently\\s+)?(offer\\s+|provide\\s+|support\\s+|consider\\s+)?(visa\\s+|work\\s+permit\\s+)?sponsor',
      'without\\s+(the\\s+need\\s+for\\s+)?(visa\\s+|current\\s+or\\s+future\\s+)?sponsorship',
      'sponsorship\\s+(is\\s+)?not\\s+(available|offered|provided|possible)',
      'not\\s+(in\\s+a\\s+position|able)\\s+to\\s+sponsor'
    ],
    // a posting that asks for the right to work in the UK: kept, with this line in Notes (private/configure_workflow.mjs
    // puts your own wording here from private/sponsor_right_to_work_note.txt)
    right_to_work_patterns: ['right\\s+to\\s+work\\s+in\\s+the\\s+(uk|united\\s+kingdom)', '(existing|valid|current|full)\\s+(uk\\s+)?right\\s+to\\s+work', 'must\\s+(already\\s+)?(have|hold)\\s+(the\\s+|a\\s+)?(full\\s+)?(right|authori[sz]ation|permit)\\s+to\\s+work'],
    right_to_work_note: 'Asks for the right to work in the UK: check you will have it by the start date.',
    // Companies House (free API key, a "Basic Auth" credential named "Companies House": the key as User, Password empty).
    // Off until the key is set up: then company status comes from your shortlist's Step 4 where it has one, else "Check".
    companies_house: { enabled: false, max_lookups: 60, recheck_days: 30, not_found_days: 7, pace_ms: 600 },   // a name not found is tried again after 7 days
    // pm3 (27 Nov 2026): a UK company not on the register by its brand gets one free read of its own home page (honest user
    // agent, the careers reader's polite rules, stopped at the first block) for the legal name in its footer ("registered in
    // England and Wales as X Ltd", "(c) X Limited"); the register is matched again by that name. Kept in sponsor_ch_cache.json
    // (legal); private/configure_workflow.mjs copies the finds into private/sponsor_confirmed.json with their source.
    legal_lookup: { enabled: true, max_per_run: 10, recheck_days: 180 }
  },
  recheck_after_days: 14,         // Researched / Contacted / Applied companies are researched again after this many days
  blocked_recheck_days: 7,        // a Google only target whose site blocks the agent (Careers Board says blocked, bot check, 403 or sign-in) is searched again after this many days
  // which companies the recheck skips. board_quiet_skip: a target whose board or careers site the daily check read
  // today is researched only when it finds a new matching role. source_rows_recheck: false = a company the job sources added
  // ("Added by the agent from job sources" in Notes) is rechecked only once it has a Tier A Pipeline row.
  research_load: { board_quiet_skip: true, source_rows_recheck: false },
  max_years_required: 3,          // postings asking for more years are skipped (playbook: apply to 1 to 3 years)
  senior_no_years_points: 10,     // seniority points (of 25) for a senior title when the posting states no years (and Tier B at most)
  product_no_years_points: 10,    // seniority points for a plain "product manager" title when the posting states no years
  // tech companies first: a Target Companies Sector with any of these words puts the company's roles ahead of
  // others in the same tier (priority order, contact drafts, Hunter budget). Fit scores do not change.
  // tools a posting names, listed in the Pipeline row's Notes ("Tools named: ..."); between roles with the same fit,
  // the one naming more of them ranks first. Fit scores do not change.
  tool_tags: ['Salesforce', 'HubSpot', 'Databricks', 'Snowflake', 'Clay', 'n8n', 'SQL', 'Python', 'Power BI', 'Tableau'],
  favoured_sectors: ['SaaS', 'fintech', 'payments', 'AI', 'data', 'tech', 'e-commerce', 'marketplace', 'proptech', 'HR tech'],
  // Sector for a company discovery adds: the label whose words appear most in the board's description of the
  // company or its posting ("agent: check" is added). None found = "Unknown (agent: check)".
  sector_words: [
    ['Fintech', ['fintech', 'payments', 'payment', 'banking', 'lending', 'neobank', 'crypto', 'fx', 'remittance', 'insurtech', 'wealthtech', 'financial technology']],
    ['AI', ['ai-powered', 'ai-native', 'artificial intelligence', 'machine learning', 'generative ai', 'genai', 'llm', 'llms', 'ai platform']],
    ['Data', ['data platform', 'analytics platform', 'data infrastructure', 'business intelligence', 'data cloud']],
    ['SaaS', ['saas', 'software-as-a-service', 'b2b software', 'cloud software', 'software platform', 'subscription software']],
    ['E-commerce', ['e-commerce', 'ecommerce', 'online retail', 'retail technology']],
    ['Marketplace', ['marketplace', 'marketplaces']],
    ['Proptech', ['proptech', 'real estate technology']],
    ['HR tech', ['hr tech', 'hrtech', 'payroll software', 'recruiting software', 'hr software']],
    ['Legal tech', ['legal tech', 'legaltech', 'legal technology', 'law firms', 'legal services']],
    ['Cybersecurity', ['cybersecurity', 'cyber security', 'threat intelligence', 'security platform']],
    ['Developer tools', ['developer tools', 'developer platform', 'devops', 'feature management']],
    ['EdTech', ['edtech', 'education technology', 'higher education', 'k-12']],
    ['Travel tech', ['travel tech', 'business travel', 'travel management']],
    ['Communications', ['cloud telephony', 'contact center', 'contact centre', 'call center', 'voip', 'cpaas']],
    ['Sales tech', ['sales tech', 'revenue intelligence', 'sales commissions', 'sales engagement', 'martech', 'marketing technology']],
    ['IT services', ['it services', 'managed services', 'managed cloud', 'systems integrator', 'it consulting']],
    ['Tech', ['technology company', 'tech company', 'software company', 'software', 'tech']]
  ],
  languages_spoken: ['English'],  // a posting that requires another language is held (add any others you speak)
  // languages the agent looks for in a posting: required = held (the reason names it); "preferred", "a plus" or
  // "nice to have" = kept, with "<Language> preferred, not required" in Notes, after English-only roles of its tier
  languages_watch: ['Arabic', 'French', 'German', 'Dutch', 'Spanish', 'Italian', 'Portuguese', 'Turkish', 'Russian', 'Ukrainian', 'Polish', 'Greek',
                    'Swedish', 'Danish', 'Norwegian', 'Finnish', 'Czech', 'Romanian', 'Hungarian', 'Hebrew', 'Farsi', 'Persian', 'Kurdish', 'Hindi',
                    'Bengali', 'Punjabi', 'Tamil', 'Mandarin', 'Chinese', 'Cantonese', 'Japanese', 'Korean', 'Malay', 'Indonesian', 'Thai', 'Vietnamese', 'Tagalog'],
  // a requirement written in the language itself ("vloeiend Nederlands", "Goede beheersing van zowel Nederlands als Engels"):
  // names = the language's own name for itself; require / prefer = its words for required and preferred (whole words)
  languages_native: {
    Dutch: { names: ['nederlands', 'nederlandse'], require: ['vloeiend', 'beheersing', 'vereist', 'spreekt', 'schrijft', 'spreek', 'moedertaal', 'kennis van', 'uitstekend', 'uitstekende', 'goede', 'goed', 'perfect', 'noodzakelijk', 'verplicht'],
      prefer: ['pré', 'pluspunt', 'een plus', 'bij voorkeur', 'is een voordeel', 'strekt tot aanbeveling'] },
    German: { names: ['deutsch', 'deutschkenntnisse'], require: ['fließend', 'fliessend', 'verhandlungssicher', 'sehr gute', 'gute', 'muttersprache', 'zwingend', 'erforderlich', 'vorausgesetzt'],
      prefer: ['von vorteil', 'wünschenswert', 'ein plus'] },
    French: { names: ['français', 'francais', 'française'], require: ['courant', 'maîtrise', 'maitrise', 'obligatoire', 'exigé', 'exige', 'bilingue', 'langue maternelle'],
      prefer: ['un plus', 'un atout', 'souhaité', 'souhaitable'] }
  },
  // a posting written in one of these languages (its common words outnumber English ones: at least min_hits, and
  // ratio x the English count) is held as that language required, whatever it says about languages (LARKSPUR HEALTH 2, 19 Nov 2026)
  languages_written: {
    min_hits: 12, ratio: 2,
    english: ['the', 'and', 'you', 'with', 'for', 'our', 'will', 'your', 'are', 'this', 'that', 'have', 'from', 'what', 'who', 'work', 'team', 'about'],
    Dutch: ['de', 'het', 'een', 'en', 'van', 'je', 'jij', 'wij', 'voor', 'met', 'naar', 'zijn', 'wordt', 'ook', 'bij', 'ons', 'onze', 'jouw', 'als', 'niet', 'dat', 'wat', 'heb', 'hebt', 'werk', 'medewerker', 'functie'],
    German: ['der', 'die', 'das', 'und', 'mit', 'für', 'wir', 'sie', 'ihre', 'unsere', 'eine', 'einen', 'ist', 'bei', 'zu', 'von', 'auf', 'dich', 'du', 'deine', 'werden', 'oder'],
    French: ['le', 'la', 'les', 'et', 'des', 'une', 'pour', 'vous', 'nous', 'avec', 'dans', 'sur', 'votre', 'notre', 'est', 'au', 'aux', 'du', 'poste', 'vos', 'nos']
  },
  trust_updated_dates: false,     // ATS "updated" dates are not posting dates: hold as date unknown
  trust_first_seen_dates: false,  // boards with no posting date (Pinpoint): "first seen by the agent" is not a posting date, so the role is held as date unknown
  trust_search_result_dates: true,// Google result dates (Serper fallback) count as posting dates
  max_verification_age_days: 180, // Hunter verification older than this = not verified
  // fit adjustments in code after the model's score (fitAdjust; no extra tokens).
  // Written as "Fit Adjust: ..." in Fit Reason. A held role goes to Holds with the reason instead.
  fit_adjust: {
    enabled: true,
    tier_a_min: 85,               // an adjusted fit under this is Tier B at most
    not_pick_below: 75,           // a Shortlisted row adjusted under this gets "Not a pick <date>: fit adjusted (...)"
    nl_unchecked: -15,            // Netherlands: the employer's IND sponsor status not known (register unreachable) or unclear
    ie_floor_eur: 40904,          // Ireland: Critical Skills minimum a year; a stated salary under it is held
    ie_no_salary: -5,             // Ireland: no salary stated
    senior: -15,                  // a senior word in the title, or 5+ years asked
    years4: -8,                   // 4 years asked
    senior_words: ['senior', 'lead', 'manager', 'head', 'principal', 'staff'],   // Sr, Snr and Mgr are read as these (expandAbbr); "Staff" is a senior level (6 Dec 2026)
    junior_manager: ['account manager', 'key account manager', 'national account manager', 'corporate account manager', 'assistant manager', 'associate product manager', 'junior product manager', 'associate manager'],   // not a senior manager title
    gap: -10, gap_max: -20,       // each core requirement you lack (answer bank 12b), at most -20 in all
    gaps: {
      'Jira/Agile/UAT': ['jira', 'agile', 'scrum', 'uat', 'user acceptance testing', 'user stories', 'confluence', 'visio'],
      'CRM admin': ['salesforce administrator', 'salesforce admin', 'hubspot administrator', 'hubspot admin', 'crm administrator', 'crm admin', 'crm administration', 'administration of hubspot', 'administration of salesforce', 'administration, governance and optimisation of hubspot'],
      'Alteryx': ['alteryx'],
      'technology roadmap': ['technology roadmap', 'it strategy', 'it roadmap'],
      'budgeting': ['budget owner', 'budget ownership', 'budget holder', 'own the budget', 'owning the budget', 'manage the budget', 'manage budgets', 'managing budgets', 'budget management'],   // owning a budget; supporting budgeting is not a gap
      'CPQ': ['cpq'],
      'Databricks/PySpark': ['databricks', 'pyspark'],
      'Looker': ['looker'],
      'Marketo': ['marketo'],
      'Microsoft Dynamics': ['dynamics 365', 'microsoft dynamics', 'dynamics crm']
    },
    // requirements read as patterns (a sentence that is not nice-to-have). Years of quota sales or selling (Juniper Vale's
    // "at least 3 years of sales experience with a revenue quota"); sales operations, enablement and analytics years do not count.
    gap_patterns: {
      'quota sales experience': ['\\b\\d+\\s*\\+?\\s*(?:or more\\s+)?years?[\'\u2019]?\\s+(?:of\\s+)?(?:experience\\s+(?:in|of|with)\\s+)?(?:[a-z0-9-]+\\s+){0,3}?(?:sales|selling)\\b(?!\\s*(?:and\\s+marketing\\s+)?(?:operations|ops|enablement|analytics|analysis|support|strategy|engineering|engineer|systems|data|reporting|planning|finance|admin|excellence))',
        '\\b(?:revenue|sales)\\s+quota\\b', '\\bquota[- ]carrying\\b', '\\btrack record of (?:hitting|exceeding|achieving|meeting)\\s+(?:your\\s+)?(?:sales\\s+)?(?:targets|quotas?)\\b']
    },
    eng: -20,                     // a pure software or data engineering role whose main stack you lack
    eng_titles: ['software engineer', 'software developer', 'data engineer', 'backend engineer', 'frontend engineer', 'full stack', 'fullstack', 'platform engineer', 'machine learning engineer', 'ml engineer', 'devops', 'site reliability'],
    eng_stack: ['spark', 'scala', 'kubernetes', 'docker', 'terraform', 'java', 'golang', 'kafka', 'airflow', 'c#', '.net', 'rust', 'hadoop']
  },
  tiers: { A: 70, B: 60 },        // fit >= A -> Tier A; >= B -> Tier B; else Skip (playbook: under 60 = Skip)
  // and the model's skills + domain points (out of 45) must reach these too: below B is held at the fit gate,
  // below A is Tier B at most. Track and seniority (decided in code) alone cannot carry a role.
  model_min: { A: 30, B: 20 },

  // --- Target Companies: which rows a run takes, by Status
  targets: {
    first: ['To research', ''],                       // researched first (a blank Status counts as To research)
    recheck: ['Researched', 'Contacted', 'Applied'],  // again once Last Researched is older than recheck_after_days
    never: ['Parked', 'Not a fit'],                   // Not a fit (agencies and the like) is never researched
    after_research: 'Researched',                     // what a To research row becomes after the agent researched it
    add_discovered: true,                             // companies found by discovery are added as new rows
    max_added_per_run: 10                             // new rows per run (the rest are listed in Holds)
  },
  // A Pipeline row in one of these statuses keeps its company out of research for skip_company_days ([] = off)
  skip_company_statuses: ['Rejected', 'Withdrawn'],
  skip_company_days: 90,
  // One active role per company: a Pipeline row in any other Status is active. A company with an active row gets
  // no new role: its other matching roles go to Holds ("Another role at <company> is active"), with no draft or
  // Hunter lookup. Once the active row closes, the next research brings the held roles back and keeps the best.
  // the Set status link (localhost:5681/set-status). statuses = the workbook's Status drop-down; anything else is refused
  set_status: { statuses: ['Shortlisted', 'Applied', 'Outreach Sent', 'Replied', 'Screening', 'Interview 1', 'Interview 2+', 'Case / Task', 'Offer', 'Rejected', 'Ghosted', 'Withdrawn', 'Expired', 'Not accepting applications'] },
  closed_statuses: ['Rejected', 'Ghosted', 'Withdrawn', 'Expired', 'Not accepting applications'],   // the agent writes only Expired now; 'Not accepting applications' stays so old values still count as closed
  active_roles_per_company: 1,
  // other names a job source may use for one of your Target Companies (any case): alias -> the name in Target
  // Companies. A name that is a target's name plus a place or region ("BDO UK", "Amazon UAE") is matched without a line here.
  company_aliases: { 'amazon web services': 'Amazon', 'aws': 'Amazon', 'amazon web services aws': 'Amazon' },
  company_place_words: ['uk', 'united kingdom', 'ireland', 'uae', 'ksa', 'saudi arabia', 'qatar', 'oman', 'netherlands', 'nl', 'mena', 'middle east', 'emea', 'gcc',
                        'europe', 'international', 'global', 'llp', 'ltd', 'limited', 'plc', 'inc', 'group'],
  // one role posted twice (company names without place and Ltd/Group words, same title and market within days; or texts this alike)
  dup_check: { enabled: true, days: 14, text_min: 0.9 },
  apply_by: { soon_days: 7, close_on_date: true },   // the posting's closing date (Apply By): Notes 'closing soon' within soon_days, first among equal picks; on the date a Shortlisted row is closed without reading the posting
  apply_link_check: {         // the Apply link's host against the company's Website Domain; a flag is a Notes line "check the apply link: ...", never a drop
    test_labels: ['staging', 'stage', 'stg', 'test', 'testing', 'dev', 'uat', 'qa', 'sandbox', 'preview', 'demo', 'impl'],   // a host part equal to one of these
    shorteners: ['bit.ly', 'tinyurl.com', 't.co', 'ow.ly', 'goo.gl', 'rebrand.ly', 'lnkd.in', 'buff.ly', 'is.gd', 'cutt.ly', 'shorturl.at', 'tiny.cc', 'rb.gy', 'shorte.st', 't.ly', 'bl.ink', 's.id'],
    board_hosts: ['greenhouse.io', 'lever.co', 'ashbyhq.com', 'workable.com', 'myworkdayjobs.com', 'myworkdaysite.com', 'myworkday.com', 'smartrecruiters.com', 'pinpointhq.com',
      'teamtailor.com', 'recruitee.com', 'bamboohr.com', 'icims.com', 'jobvite.com', 'successfactors.com', 'successfactors.eu', 'sapsf.com', 'sapsf.eu', 'oraclecloud.com', 'taleo.net',
      'eightfold.ai', 'personio.de', 'personio.com', 'breezy.hr', 'rippling.com', 'dover.com', 'linkedin.com', 'bayt.com', 'gulftalent.com', 'indeed.com', 'naukrigulf.com',
      'zohorecruit.com', 'zohorecruit.eu', 'applytojob.com', 'phenompeople.com', 'avature.net', 'talentera.com', 'jobs.lever.co', 'careers-page.com', 'hibob.com', 'workdayjobs.com'],
  },
  dream_targets: [],              // companies that may have dream_active_roles (private/configure_workflow.mjs fills it)
  dream_active_roles: 2,

  // --- How the agent fills your Pipeline and Outreach columns
  pipeline_values: {
    status: 'Shortlisted',
    cv_version: { A: 'Tailored', B: 'track' },         // 'track' = the master CV of the role's track (BA, GTM, STRAT, SALES, PRODUCT; a product analyst uses BA: cv_master_by_title)
    markets: ['UAE', 'Saudi Arabia', 'Qatar', 'Oman', 'Remote', 'Netherlands', 'Ireland', 'UK', 'Pakistan', 'Hong Kong'],   // anything else = Other
    // Source: the first entry found in the job link's web address. ATS and company pages = Company site; anything else = Other.
    sources: [['linkedin.com', 'LinkedIn'], ['bayt.com', 'Bayt'], ['gulftalent.com', 'GulfTalent'], ['naukrigulf.com', 'Naukrigulf'],
      ['gtmepulse.com', 'Startup board'], ['getcargo.ai', 'Startup board'], ['welcometothejungle.com', 'Startup board'], ['otta.com', 'Startup board'],
      ['wellfound.com', 'Startup board'], ['workatastartup.com', 'Startup board']],
    next_action: {
      A: 'Apply with a tailored CV, then send the note in Outreach',
      A_no_draft: 'Apply with a tailored CV',
      B: 'Apply with the {cv} master CV (tweak the summary)'
    }
  },
  // --- Daily picks (Batch E, apply-v1): each run marks the best Shortlisted, not-applied Pipeline rows in Next Action as
  //     "APPLY TODAY (n): <what it said before>" (no new column). At most picks + backups rows carry a mark at any time; a
  //     row that drops out of the top, is applied, moves on or passes max_age_days gets its old Next Action back
  daily_picks: {
    enabled: true,
    gulf_sales_share: 0.33,       // about 1 in 3 UAE, Saudi Arabia and Qatar candidates are AM / KAM / AE / BD roles (never SDR/BDR) when enough qualify
    abroad_boost: 3,              // ranking points (never the Fit Score) for a Gulf employer that clearly hires from abroad (relocation, visa, multinational, group, VC-backed)
    // the Daily applications target on the Dashboard (Daily Applications Target, 1-30) replaces 8 picks + 2 backups.
    // The run ranks a candidate list of target x (1 + candidate_extra) roles and marks the first target as provisional picks
    // ("PICK (n)"); the planner's review (planner_review.json) decides the final list, and the 10:11 fix task sets APPLY TODAY.
    target: 15,                   // used when the Dashboard cell is blank or not a whole number from 1 to 30
    candidate_extra: 0.5,         // candidates = target + 50% (23 for 15)
    provisional_prefix: 'PICK',   // the run's mark until the planner's review; the fix task turns final ones into APPLY TODAY
    tailor_top_n: 10,             // the first 10 of the planner's final list get a tailored CV; ranks 11+ the master send copy (approved 2 Dec)
    picks: 15,                    // kept for older readers: the target when nothing else is known
    backups: 0,                   // no backups any more (the candidate list covers them)
    pack_ranks: 0,                // the run writes no Pack lines; the pack task builds packs for the planner's final list only
    company_limit: { max: 2, days: 30 },   // at most 2 applications to one company in 30 days (Applied Date + today's list); dream targets exempt
    fresh_bands: [2, 4, 7],       // within tier and fit band, posted 0-2 days first, then 3-4, then 5-7
    older_fill: { enabled: true, min_days: 8, max_days: 21 },   // when picks are short after the top-up, open roles first published 8-21 days ago that pass every other check, below fresh roles; Notes 'older posting (<n> days)'
    fill_min_fit: 80,             // fewer than picks + backups rows at min_fit: the rest come from Tier A rows at fit fill_min_fit..min_fit-1, same order
    // CV: a pick whose CV Version says Tailored gets a tailored CV whatever its rank; every other pick uses the master CV the row names (tailor in picks_<date>.json)
    tier: 'A',                    // only this tier
    min_fit: 85,                  // Fit Score at least this
    high_fit: 90,                 // fit 90+ ranks before 85-89
    max_age_days: 7,              // posted (Posted Date, else Date Added) within this many days
    first_tracks: ['GTM', 'BA'],  // these before STRAT and PRODUCT; SALES (the last track_priority entry) always last
    uk_sponsor_yes: true,         // a UK role only when its Target Companies row says Hires Expats / Sponsors? = Yes
    prefix: 'APPLY TODAY',        // the conditional formatting looks for this
    pack_root: 'private/Applications',   // Notes line "Pack: <pack_root>/<date>/<Company>_<Role>/"
    jd_chars: 20000,              // job text kept for the pack task (picks_<date>.json in files_dir, live runs only)
    need_text: true,              // a row whose job text the agent never had (not scored this run, not in pick_texts.json) is not marked
    jd_min_chars: 600,            // a pick's text shorter than this is marked jd_short: the pack task reads the job page again
    jd_keep_days: 30,             // pick_texts.json in files_dir keeps each pick's job text this long (picks carried over from earlier runs)
    // a candidate with no saved text has its posting read (never LinkedIn) and is scored again from that text (Groq, inside
    // stop_scoring_at) before it can be marked; a failed fetch or a score below the pick rules skips it for the day
    rescore: { enabled: true, max: 4, retry_days: 3 },
    // 12 Dec 2026 (the user, via the planner: "the agent does not skip any roles that do not have career sites"): every Shortlisted row
    // keeps its posting text in pick_texts.json (keep_all_texts: every new row's text, whatever its tier); a Shortlisted row whose
    // text the agent does not have goes to text_queue.json in files_dir. The 07:31 browser reader reads the queue's non-LinkedIn
    // pages logged out; the 09:00 review reads its LinkedIn pages (and Glassdoor or Indeed pages the logged-out reader could not
    // read) in the user's signed-in Chrome (Claude in Chrome), the 10:11 fix task only what is still queued: at most
    // daily_max a day together, one at a time, gap_s apart, stopping for the day at any warning, sign-in wall, bot check or 429
    // (tools/text_queue.mjs). Until its text is read a UK row is "UK job code: not checked yet (posting text pending)": no mark,
    // never held or withdrawn on its title (hard_hold titles aside). A UK row whose text arrived from the queue is checked by the
    // next run's re-score (uk_queue_max a run) or by private/uk_recheck.mjs in the fix task.
    keep_all_texts: true,
    // source_max job-board roles not in Pipeline yet whose alert card is too short to
    // judge join the queue after the Shortlisted rows (LinkedIn ones go to the signed-in readers: the 09:00 review's Chrome, then the
    // 09:30 planner, reader "planner"); chrome_hosts: hosts whose page the signed-in readers may read when the logged-out reader could
    // not (a block there sets that host aside for the day instead of stopping the browser reader)
    // daily_max 25 -> 40, source_max 10 -> 20, linkedin_max: LinkedIn pages (signed-in readers) at most 30 of them a day
    text_queue: { enabled: true, daily_max: 40, gap_s: [10, 20], uk_queue_max: 6, source_max: 20, linkedin_max: 30, chrome_hosts: ['glassdoor', 'indeed', 'bayt', 'gulftalent', 'naukrigulf'] }
  },
  // --- Top-up (2 Dec 2026, C3): when the carry-over pool and this run's expected new candidates fall short of the candidate list,
  //     the run takes more companies (the next deferred ones of the focus market, or the markets in priority order) and scores more
  //     waiting source roles, in rounds. Every filter, hold, sponsor check and the Groq budget guard still apply.
  topup: {
    enabled: true,
    rounds: 2, rounds_big: 3,     // at most 2 rounds (3 when the target is 20 or more)
    minutes: 30, minutes_big: 45, // top-up companies are left for the next run once the run has gone normal_minutes + this
    normal_minutes: 50,           // how long a normal run takes before the top-up companies start (07:43 -> about 08:35)
    companies_per_round: 8,       // deferred companies added per round
    roles_per_round: 8,           // extra waiting source roles scored per round (6 -> 8 on 14 Dec, night B3)
    yield_per_company: 0.3,       // expected new candidates per researched company (for deciding the rounds)
    yield_per_role: 0.4,          // expected new candidates per scored source role
    safety: 1.25                  // rounds go on until the estimate reaches the need x this (the estimate said 24, the run found 19)
  },
  // --- Evening backlog run (2 Dec 2026, Part G): 20:13 through the Run link with kind=backlog, for 7 days. Target Companies
  //     research only (never researched first, then the oldest overdue), up to daily_company_cap; no alert mail, Apify, JSearch,
  //     LinkedIn search, discovery, top-up, open check, picks, inbox or summary email. Runs row mode "backlog". It stops once
  //     backlog_never is 0 and backlog_overdue is under overdue_below, or after `until`.
  // OFF by the user's choice: the LaunchAgent is unloaded and its plist moved to ~/.job-search-agent/off/, and until
  // is past, so a kind=backlog call is refused too. To turn it back on: set a future until here, publish, then run tools/catchup/install_backlog_run.sh
  backlog_run: { until: '2026-12-13', overdue_below: 20 },
  backlog_warn_days: 5,           // the summary warns when backlog_never stays above 0 this many runs in a row
  // --- Open check: before picks, each run re-reads the postings of open Pipeline rows: APPLY TODAY rows
  //     first, then rows that could be picked, then other Shortlisted rows, then Applied and later rows; the oldest check first.
  //     LinkedIn job pages are read logged out inside the LinkedIn job-page budget (sources.linkedin.job_pages) with the same
  //     stop-at-the-first-wall rule; company and job-system pages once each, politely. A closed Shortlisted row becomes
  //     Expired (score-v32: LinkedIn's "No longer accepting applications", a page gone or closed wording alike), with a Notes line, and the
  //     next pick moves up; an Applied or later row keeps its Status and gets "Posting closed <date>" in Notes once. A page that
  //     can't be read (blocked, sign-in, error) is "not checked", never closed. Last check dates: sources_state.json (open_checked)
  open_check: {
    li_fail_close_hours: 48,   // a LinkedIn-only row is closed after a second failed load at least this many hours after the first (or on closed wording)
    enabled: true,
    max_linkedin: 5,              // LinkedIn job pages per run for this check (counted in the day's job_pages); the first 429 stops LinkedIn for the day (11 Dec 2026: 5, was 10)
    linkedin_max_group: 0,        // LinkedIn pages only for picks (0; candidates were 1); the planner's morning check reads every LinkedIn row
    skip_li_after_block: true,    // a day after LinkedIn blocked its first request, no LinkedIn job pages here (company pages only)
    max_pages: 12,                // company or job-system pages per run (picks and pick candidates only)
    fallback_pages: 20,           // once LinkedIn stops at a wall, up to this many more rows are checked on the company's own posting
    pause_ms: 1500,               // between two company pages
    time_s: 210,                  // the whole check stops after this many seconds (210 since 20 Nov 2026, for linkedin_gap_s)
    linkedin_gap_s: 12,           // at least this many seconds between two LinkedIn job pages in this check (it runs after the daily search)
    linkedin_phrases: ['No longer accepting applications', 'Not currently accepting applications'],   // 3 Dec: LinkedIn's second wording   // on a LinkedIn job page: Expired
    closed_phrases: ['no longer accepting applications', 'not currently accepting applications', 'position has been filled', 'this position is no longer available', 'job is closed',
      'this job has expired', 'job has expired', 'job is no longer available', 'this job is no longer open', 'posting has closed', 'vacancy has closed',
      'no longer accepting candidates', 'this role is no longer open', 'this job posting is no longer active']
  },
  // --- Inbox tracking (Batch E3, apply-v1): every Outlook folder, read only (nothing is moved, marked or deleted). Mail from a
  //     tracked company's domain, an application system, or an Outreach contact is sorted by the phrases below (code decides;
  //     no model) and matched to one open Pipeline row. write: false = preview: the planned changes go to inbox_<date>.json in
  //     files_dir and nothing is written to the workbook
  inbox: {
    enabled: true,
    write: true,                  // on since 18 Nov 2026; false = preview only (also for the Outreach sync below)
    propose_status: true,         // a rejection or interview email is a proposal (inbox_<date>.json, the summary email) the planner confirms through the set-status link; confirmations (Applied) stay automatic
    days: 2,                      // mail received in the last N days (each change is made once; repeats are skipped)
    catchup_max_days: 14,         // after a pause or failed runs, read back to the last live run, at most this many days
    max_list: 250,                // messages listed per run
    max_read: 40,                 // candidate messages read in full per run
    skip_senders: ['jobalert', 'alert', 'newsletter', 'digest', 'jobs-listings', 'jobs-noreply@linkedin', 'messages-noreply@linkedin', 'notifications-noreply@linkedin',
      'invitations@', 'login@', 'register', 'candidatesupport@', 'notify@bayt', 'jobs@gulftalent', 'noreply@glassdoor'],   // job alert and digest senders are never read here
    park_days: 90,                // a rejection parks the company this long, then it goes back to To research
    // LinkedIn Easy Apply confirmations ("Alex, your application was sent to <Company>") count as confirmations;
    // the company comes from the subject only (the body lists other jobs)
    easy_apply: { senders: ['jobs-noreply@linkedin.com'], subject: 'your application was sent to',
      update_subject: 'your application to' },   // LinkedIn's "Your application to <Role> at <Company>" updates (a rejection) are read too
    // LinkedIn notification emails, every folder. "<name> accepted your invitation" = Notes "LinkedIn accepted <date>"
    // on the one Outreach row with that name (company too when shown), so the follow-ups list says "connected"; "<name> sent you a new
    // message" / "replied to your message" = Replied? Yes and Reply Date (the Outreach sync then moves Pipeline to Replied). Outcome stays
    // yours. A name that matches no single Outreach row changes nothing and is listed under not matched.
    linkedin_social: { senders: ['invitations@linkedin.com', 'messages-noreply@linkedin.com', 'messaging-digest-noreply@linkedin.com',   // 4 Dec: "<Name> just messaged you" comes from the digest sender
      'notifications-noreply@linkedin.com', 'inmail-hit-reply@linkedin.com'],
      accepted: ['accepted your invitation', 'accepted your connection request'],
      message: ['sent you a new message', 'sent you a message', 'replied to your message', 'just messaged you', 'new message from'] },
    // a row you set to one of these with no Applied Date gets one: the confirmation email's date, else the
    // day the change happened (the previous run's date on a morning run, else today), with "Applied Date filled by agent <date>: check"
    fill_applied_statuses: ['Applied', 'Screening', 'Interview 1', 'Interview 2+', 'Case / Task', 'Offer'],
    ats_domains: ['greenhouse.io', 'greenhouse-mail.io', 'lever.co', 'hire.lever.co', 'ashbyhq.com', 'workable.com', 'workablemail.com',
      'myworkday.com', 'myworkdayjobs.com', 'smartrecruiters.com', 'smartrecruiters.net', 'pinpointhq.com', 'teamtailor.com', 'teamtailor-mail.com',
      'recruitee.com', 'bamboohr.com', 'icims.com', 'jobvite.com', 'successfactors.com', 'successfactors.eu', 'oraclecloud.com', 'taleo.net',
      'eightfold.ai', 'personio.de', 'personio.com', 'breezy.hr', 'rippling.com', 'dover.com', 'linkedin.com', 'bayt.com', 'gulftalent.com', 'indeed.com', 'workday.com'],
    phrases: {                    // checked in this order on the subject and text; the first that matches decides
      offer: ['offer letter', 'pleased to offer you', 'delighted to offer you', 'formal offer', 'extend an offer', 'offer of employment', 'pleased to offer', 'delighted to offer'],   // only in a sentence that is not conditional; a confirmation subject wins
      rejection: ['unfortunately', 'not to move forward', 'not be moving forward', 'not moving forward with your', 'decided to pursue other candidates',
        'move forward with other candidates', 'will not be progressing', 'not been successful', 'were unsuccessful', 'regret to inform', 'position has been filled',
        'decided not to proceed', 'not been selected', 'no longer under consideration', 'chosen to move forward with',
        // "don't have any relevant opportunities", "decided not to move forward" and the planner's list (missed on 30 Nov and 2 Dec)
        'not be proceeding', 'not proceeding with your', 'no relevant opportunities', 'any relevant opportunities that fit', 'not progressed', 'not be progressed',
        'decided to pursue other', 'pursue other candidates', 'proceed with other candidates', 'progress with other candidates', 'selected other candidates',
        'chosen other candidates', 'other candidates whose', 'other candidates who more closely',
        'won\'t be progressing', 'won\u2019t be progressing', 'not be progressing your', 'won\'t be moving forward', 'won\u2019t be moving forward'],   // "we won't be progressing your application further this time"
      rejection_patterns: ['\\bnot\\b[^.!?]{0,40}\\bmove forward\\b'],   // "not ... move forward" in one sentence
      interview: ['invite you to an interview', 'invite you to interview', 'invitation to interview', 'interview invitation', 'schedule an interview',
        'schedule a call', 'book a time', 'calendly.com/', 'phone screen', 'like to speak with you', 'like to invite you', 'availability for an interview', 'first round interview', 'first-round interview'],
      assessment: ['complete the assessment', 'complete an assessment', 'complete our assessment', 'invite you to complete', 'case study', 'take-home', 'take home assignment',
        'coding challenge', 'hackerrank.com/', 'codility.com/', 'testgorilla.com/'],
      confirmation: ['thank you for applying', 'thanks for applying', 'received your application', 'application has been received', 'application was received',
        'your application was sent to', 'thank you for your application', 'we have your application', 'application submitted']
    }
  },
  // --- Outlook drafts (Batch E4, apply-v1): an Outreach row with a verified email (Email Status valid), Channel Email, an email
  //     draft and no Date Sent gets that draft in your Outlook Drafts folder (recipient, subject, body), once; its Notes get
  //     "In Outlook drafts <date>". Never sent: the agent only creates drafts (POST /me/messages), never calls send.
  //     write: false = preview: the drafts it would make go to drafts_<date>.json in files_dir
  outlook_drafts: {
    enabled: true,
    write: true,                  // on since 18 Nov 2026; false = preview only
    max_per_run: 10,              // drafts created per run at most
    draft_statuses: ['Shortlisted', 'Applied'],   // only when the linked Pipeline row has one of these Statuses (not Expired, Withdrawn, Rejected, Ghosted)
    mark: 'In Outlook drafts'     // the Notes line (with the date); a row with it is never drafted again
  },
  // --- Morning summary email (Batch E5, apply-v1): one email after each live run (a short one if the run fails), from your
  //     Outlook to your own address only. Hard check before sending: exactly one recipient, no Cc, Bcc or Reply-To, and it
  //     must equal both `to` and the signed-in mailbox's own address (Graph /me). `to` is filled privately
  //     (private/summary_email.json through private/configure_workflow.mjs); it needs Mail.Send on the Outlook credential
  summary_email: {
    enabled: false,               // on once Mail.Send is added and the user says so
    to: '',                       // your own address (private; never in the repo)
    max_new_rows: 15              // new Pipeline rows listed in full
  },
  // Outreach sync (4c): Date Sent -> Pipeline Outreach Date (earliest) and Status Outreach Sent; Replied? Yes -> Replied;
  // Outcome "Call booked" -> Screening; other outcomes -> a Notes line. Forward only; closed rows untouched. Writes follow inbox.write
  outreach_sync: { enabled: true },
  // README numbers (10 Dec 2026): tools/make_public.mjs counts only Pipeline rows in these markets for the README's
  // "Does it really work?" line and envelope diagram. The README follows the market focus generally.
  readme: { markets: ['UK'] },
  draft_tiers: ['A'],             // tiers that get an outreach draft (playbook: Tier A = CV + message; add 'B' to draft for both)

  // --- Markets: priority order, location words, Serper country code, sponsorship need
  //     (each inner list is one rank; markets in the same list count as equal)
  // Senior/Manager titles with pay far below the market: a Notes line "Check level and pay" and never a daily pick
  // (no hold). usual_usd_year: a rough usual yearly figure in US dollars for such a title per market; usd_per: rough rates used
  // only for this check (nothing is converted in any cell or draft). Edit the figures if they look wrong.
  low_pay: { enabled: true, share: 0.5,
    usual_usd_year: { 'UAE': 60000, 'Saudi Arabia': 60000, 'Qatar': 55000, 'Oman': 45000, 'UK': 60000, 'Ireland': 60000, 'Netherlands': 60000, 'Pakistan': 15000, 'Hong Kong': 60000, 'Remote': 40000, 'Other': 40000 },
    usd_per: { USD: 1, EUR: 1.08, GBP: 1.27, AED: 0.272, SAR: 0.267, QAR: 0.275, OMR: 2.6, BHD: 2.65, KWD: 3.25, PKR: 0.0036, INR: 0.012, CAD: 0.73, AUD: 0.65, CHF: 1.12, EGP: 0.02, JOD: 1.41 } },
  market_priority: [['UAE'], ['Saudi Arabia'], ['UK'], ['Ireland'], ['Qatar'], ['Oman'], ['Netherlands'], ['Pakistan'], ['Remote'], ['Other']],   // Other: a remote role limited to a place outside these (kept, last)
  markets: {
    'UAE':          { aliases: ['united arab emirates', 'uae', 'u.a.e', 'dubai', 'abu dhabi', 'sharjah', 'ajman', 'ras al khaimah'], gl: 'ae', search_name: 'United Arab Emirates', needs_sponsorship: true },
    'Saudi Arabia': { aliases: ['saudi arabia', 'saudi', 'ksa', 'riyadh', 'jeddah', 'dammam', 'khobar', 'neom'], gl: 'sa', search_name: 'Saudi Arabia', needs_sponsorship: true },
    'Remote':       { aliases: ['remote', 'anywhere', 'work from home', 'fully distributed'], gl: 'us', search_name: '', needs_sponsorship: false },
    'Qatar':        { aliases: ['qatar', 'doha'], gl: 'qa', search_name: 'Qatar', needs_sponsorship: true },
    'Oman':         { aliases: ['oman', 'muscat', 'sohar', 'salalah', 'duqm', 'nizwa'], gl: 'om', search_name: 'Oman', needs_sponsorship: true },   // score-v18
    'Netherlands':  { aliases: ['netherlands', 'amsterdam', 'rotterdam', 'utrecht', 'the hague', 'eindhoven', 'den haag', 'hoofddorp', 'haarlem', 'amstelveen', 'schiphol', 'leiden', 'delft', 'groningen'], gl: 'nl', search_name: 'Netherlands', needs_sponsorship: true },
    'Ireland':      { aliases: ['ireland', 'dublin', 'cork', 'galway', 'limerick'], gl: 'ie', search_name: 'Ireland', needs_sponsorship: true },
    'UK':           { aliases: ['united kingdom', 'uk', 'england', 'scotland', 'wales', 'london', 'manchester', 'edinburgh', 'birmingham', 'leeds', 'bristol', 'glasgow', 'cambridge'], gl: 'gb', search_name: 'United Kingdom', needs_sponsorship: true },
    'Pakistan':     { aliases: ['pakistan', 'lahore', 'islamabad'], gl: 'pk', search_name: 'Pakistan', needs_sponsorship: false }
  },
  // --- Remote: Remote means a role you can do from home_country: remote from anywhere, EMEA or your region.
  //     A remote role limited to a place outside your markets is kept with Market "Other" and a note in Notes (never held);
  //     Other comes after every market for Hunter lookups and drafts.
  home_country: '',   // your country (/setup asks): a remote role is Remote only when it can be done from here
  time_zone: 'Europe/London',   // the workflow's time zone (n8n settings): Runs dates are written in it
  remote_ok_words: ['anywhere', 'worldwide', 'global', 'globally', 'emea', 'mena', 'meta', 'middle east', 'gcc', 'gulf', 'south asia', 'asia', 'international'],
  // limits named in a remote role's location: [label, words (whole words), note]. Anything else named next to "remote" that is
  // not one of your markets or an OK word also makes it Other ("Limited to <places>: check you can work from <home_country>").
  remote_limited: [
    ['US', ['us', 'usa', 'u.s.', 'u.s', 'united states', 'us-based', 'us only'], 'US only: needs US work authorisation'],
    ['US time zones', ['amer', 'est', 'pst', 'cst', 'mst'], 'US time zones: check you can work those hours from {home}'],
    ['Canada', ['canada', 'canadian'], 'Canada only: needs Canadian work authorisation'],
    ['the Americas', ['north america', 'americas', 'latam', 'latin america', 'south america'], 'Americas only: check you can work from {home}'],
    ['Australia', ['australia', 'au', 'anz', 'sydney', 'melbourne', 'brisbane', 'perth'], 'Australia only: needs Australian work authorisation'],
    ['New Zealand', ['new zealand', 'nz', 'auckland', 'wellington'], 'New Zealand only: needs NZ work authorisation'],
    ['Europe', ['europe', 'eu', 'european union', 'eea'], 'Europe only: usually needs EU work authorisation'],
    ['APAC', ['apac', 'asia pacific', 'apac only'], 'APAC only: check you can work from {home}']
  ],
  // a remote role limited to one of these counts as Remote, unless the posting's own text asks for that country's
  // work authorisation, address or residence (work_auth_patterns): then it is held as "Needs US work authorisation".
  // The location alone ("Remote - US") never decides it.
  remote_ok_limits: ['US time zones'],
  // a remote role limited to the US, a US state ("Remote-California") or US places (Seattle, Denver) is held as
  // "Needs US residence"; so is any Remote or Other role whose text asks for US residence or US work authorisation
  // (work_auth_patterns.US, the sponsorship line aside). Your own Job Links are kept with a note.
  us_place_words: ['alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut', 'delaware', 'florida', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa',
    'kansas', 'kentucky', 'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan', 'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'new hampshire',
    'new jersey', 'new mexico', 'new york', 'north carolina', 'north dakota', 'ohio', 'oklahoma', 'oregon', 'pennsylvania', 'rhode island', 'south carolina', 'south dakota',
    'tennessee', 'texas', 'utah', 'vermont', 'virginia', 'washington', 'west virginia', 'wisconsin', 'wyoming', 'district of columbia', 'washington dc',
    'san francisco', 'bay area', 'los angeles', 'san diego', 'san jose', 'seattle', 'portland', 'denver', 'boulder', 'salt lake city', 'austin', 'dallas', 'houston', 'chicago',
    'boston', 'nyc', 'atlanta', 'miami', 'phoenix', 'philadelphia', 'pittsburgh', 'minneapolis', 'detroit', 'nashville', 'raleigh', 'charlotte', 'las vegas', 'sacramento'],
  // security clearance, checked in code before scoring (clearanceNeeded). A UK role whose text asks for SC, DV,
  // BPSS plus SC, "security clearance", "eligible for clearance" or similar is held as "Needs UK security clearance"; a role
  // in another market keeps a Notes line ("Mentions security clearance"). Your own Job Links are kept with a note. Wording such
  // as "no security clearance needed" does not count (clearance_negations, within the 40 characters before the match).
  // a V.I.E. posting (Volontariat International en Entreprise: a French scheme, usually for EU citizens) is held in
  // every market, title or text; your own Job Links are kept with a note. [pattern, flags]: "VIE" counts only in capitals
  // (the French word "vie" does not)
  vie_patterns: [['\\bV\\.\\s?I\\.\\s?E\\b\\.?', 'i'], ['(?<![A-Za-z])VIE(?![A-Za-z])', ''], ['\\bvolontariat\\s+international', 'i']],
  vie_reason: 'V.I.E.: usually EU citizens only',
  clearance_patterns: [
    '\\bsecurity[- ]clear(?:ance|ed)\\b',
    '\\b(?:sc|dv|ctc|nsv|npps?v\\s*\\d?)[- ]?(?:clearance|cleared|vetting|vetted|level|clearance level)\\b',
    '\\b(?:sc|dv)\\s*(?:\\/|or|and)\\s*(?:sc|dv)\\b',
    '\\bbpss\\s*(?:\\+|and|plus|\\/|,|with)\\s*(?:sc|ctc|dv)\\b',
    '\\b(?:developed|enhanced)\\s+vetting\\b',
    '\\bnational\\s+security\\s+vetting\\b',
    '\\b(?:eligible|eligibility|able|willing)\\s+(?:for|to\\s+(?:obtain|gain|achieve|hold|undergo))\\s+(?:\\w+\\s+){0,4}?(?:clearance|vetting)\\b',
    '\\b(?:active|current)\\s+(?:ts|top\\s+secret|secret)(?:\\s*\\/\\s*sci)?\\b',
    '\\bts\\s*\\/\\s*sci\\b',
    '\\bclearance\\s+(?:is\\s+)?(?:required|essential|mandatory)\\b'
  ],
  clearance_negations: '\\b(?:no|not|without|never|nor)\\b[^.;]{0,40}$',
  // residence or work permit in any market you need a visa for (needs_sponsorship; the UK keeps its own sponsor
  // rules): "must reside in the Netherlands", "currently based in the UAE", "valid UAE residence visa", "EU citizens only" or
  // "no visa sponsorship" in the posting's text is held as "Needs <country> residence or work permit". Your own Job Links are kept with a note.
  residence_check: {
    enabled: true,
    skip_markets: ['UK', 'Remote', 'Other'],
    eu_markets: ['Netherlands', 'Ireland'],   // "EU citizens only" also counts in every other market
  },
  // postings that read like a paid job-assistance service or a home-based "task" job are held "Check yourself"
  // (never a pick). A strong phrase alone counts; a weak one only with a second phrase from either list.
  // the posting places you with a client of the company (the employer behind it is not named): Tier B at most, with a note
  client_placement: ['\\bjoin(?:ing)?\\s+a\\s+(?:leading|global|major|top[- ]tier|tier[- ]1|large|well[- ]known|prestigious)\\s+(?:[A-Za-z&-]+\\s+){0,3}?[A-Za-z&-]+[\'\u2019]s\\b',
    '\\bon behalf of (?:our|a|one of our)\\s+(?:\\w+\\s+){0,2}?clients?\\b', '\\b(?:at|on)\\s+(?:the|our)\\s+client(?:[\'\u2019]s)?\\s+(?:site|premises|offices?)\\b',
    '\\bclient[- ]site\\b', '\\b(?:placed|deployed|seconded)\\s+(?:with|at|to)\\s+(?:a|our|one of our)\\s+(?:\\w+\\s+){0,2}?clients?\\b',
    // "open to relocation within the UK based on client project requirements"
    '\\brelocat\\w*\\b[^.\\n]{0,60}?\\b(?:based on|depending on|according to|in line with)\\s+(?:the\\s+)?clients?(?:[\'\u2019]s?)?\\s+(?:project\\s+)?(?:requirements|needs)\\b'],
  // consulting firms whose own staff work at their clients ("client-facing", "work with our clients", "client
  // sites"): never a client placement or "another employer" posting. Company names, compared without punctuation; a name followed by
  // more words also counts ("EY-Parthenon", "Deloitte LLP", "PwC Middle East"). Add or remove firms here.
  client_placement_exempt: ['Accenture', 'EY', 'Ernst & Young', 'EY-Parthenon', 'McKinsey', 'BCG', 'Boston Consulting Group', 'Bain', 'Deloitte',
    'PwC', 'PricewaterhouseCoopers', 'KPMG', 'Oliver Wyman', 'Kearney', 'A.T. Kearney', 'Capgemini', 'IBM', 'IBM Consulting', 'Grant Thornton',
    'BDO', 'Altman Solon', 'Konrad', 'Strategy&', 'Roland Berger', 'L.E.K. Consulting', 'Simon-Kucher', 'Baringa', 'Cognizant', 'Sablewood Tech Consulting'],
  task_job: {
    enabled: true,
    strong: ['\\bjob\\s+assistance(?:\\s+service)?\\b', '\\bhome[- ]based\\s+(?:\\w+\\s+)?tasks?\\b', '\\bregistration\\s+fees?\\b', '\\bprocessing\\s+fees?\\b',
      '\\b(?:pay|paid)\\s+per\\s+task\\b', '\\bvisa\\s+(?:assistance|processing)\\s+(?:service|fee)s?\\b'],
    weak: ['\\bnever\\s+(?:be\\s+asked\\s+to\\s+)?pay\\s+(?:a|any)\\s+fees?\\b', '\\bwork\\s+from\\s+home\\s+tasks?\\b', '\\bonline\\s+tasks?\\b',
      '\\breliable\\s+computer\\b', '\\bno\\s+experience\\s+(?:needed|required)\\b', '\\bweekly\\s+pay(?:out|ments?)\\b', '\\brelocation\\s+assistance\\s+\\(where\\s+applicable\\)'],
    reason: 'Check yourself: reads like a paid job-assistance service or a home-based task job',
  },
  // the posting's own text names an on-site or office place outside your markets ("on-site in Alexandria, Egypt",
  // "Location: Cairo"): held as "On-site in <place> (the posting's text): outside your markets", whatever the source's location
  other_places: ['egypt', 'cairo', 'alexandria', 'giza', 'jordan', 'amman', 'lebanon', 'beirut', 'kuwait', 'bahrain', 'manama', 'iraq', 'baghdad', 'erbil',
    'turkey', 'istanbul', 'ankara', 'india', 'bangalore', 'bengaluru', 'mumbai', 'new delhi', 'delhi', 'gurgaon', 'gurugram', 'noida', 'hyderabad', 'pune', 'chennai', 'kolkata',
    'sri lanka', 'colombo', 'bangladesh', 'dhaka', 'morocco', 'casablanca', 'tunisia', 'tunis', 'algeria', 'nigeria', 'lagos', 'kenya', 'nairobi', 'south africa',
    'johannesburg', 'cape town', 'germany', 'berlin', 'munich', 'hamburg', 'frankfurt', 'france', 'paris', 'spain', 'madrid', 'barcelona', 'portugal', 'lisbon',
    'italy', 'milan', 'rome', 'poland', 'warsaw', 'krakow', 'romania', 'bucharest', 'greece', 'athens', 'cyprus', 'limassol', 'nicosia', 'belgium', 'brussels',
    'switzerland', 'zurich', 'geneva', 'austria', 'vienna', 'sweden', 'stockholm', 'denmark', 'copenhagen', 'norway', 'oslo', 'finland', 'helsinki',
    'czech republic', 'prague', 'hungary', 'budapest', 'bulgaria', 'sofia', 'serbia', 'belgrade', 'ukraine', 'kyiv', 'estonia', 'tallinn', 'lithuania', 'vilnius',
    'luxembourg', 'israel', 'tel aviv', 'singapore', 'malaysia', 'kuala lumpur', 'philippines', 'manila', 'indonesia', 'jakarta', 'vietnam', 'thailand', 'bangkok',
    'japan', 'tokyo', 'china', 'shanghai', 'beijing', 'hong kong', 'australia', 'sydney', 'melbourne', 'new zealand', 'canada', 'toronto', 'vancouver', 'montreal',
    'united states', 'usa', 'new york', 'san francisco', 'mexico', 'brazil', 'sao paulo', 'argentina', 'buenos aires', 'colombia', 'bogota', 'chile', 'santiago'],
  work_auth_patterns: {
    US: [
      '(authori[sz]ed|authori[sz]ation|eligible|eligibility|right)\\s+to\\s+work\\s+(?:\\w+\\s+){0,3}?(?:in\\s+)?(?:the\\s+)?(us|u\\.s\\.?|usa|united states)\\b',
      '\\b(us|u\\.s\\.?|usa|united states)\\s+work\\s+(authori[sz]ation|permit|eligibility)',
      '\\b(us|u\\.s\\.?)\\s+(citizen(ship)?|person|permanent resident)s?\\b|green\\s+card',
      '\\b(must|need to|required to|should)\\s+(?:\\w+\\s+){0,2}?(reside|live|be located|be based|be living|have an? (?:permanent |physical |residential )?address)\\s+(?:\\w+\\s+){0,3}?in\\s+(?:the\\s+|one of the\\s+)?(us|u\\.s\\.?|usa|united states|contiguous|continental|lower 48|following (?:us )?states)',
      '\\b(us|u\\.s\\.?|united states)[- ](based|resident|residents|residence|address)\\s+(only|required|candidates)',
      '\\b(must|need to|required to)\\s+(?:\\w+\\s+){0,2}?(be located|reside|be based|work)\\s+(?:\\w+\\s+){0,2}?in\\s+(?:the\\s+)?(eastern|central|pacific|mountain|est|cst|pst|mst)\\b',
      '(no|not|unable to|cannot|can\'t|do not|don\'t|will not|won\'t)\\s+(offer\\s+|provide\\s+|support\\s+)?(visa\\s+|employment\\s+)?sponsor'
    ]
  },
  // words that are not a place, ignored when looking for a place next to "remote"
  remote_filler_words: ['remote', 'remotely', 'fully', 'full', 'time', 'part', 'first', 'friendly', 'hybrid', 'flexible', 'optional', 'home', 'from', 'work', 'based', 'only',
                        'or', 'and', 'in', 'the', 'any', 'location', 'locations', 'multiple', 'office', 'distributed', 'contract', 'permanent', 'role', 'position', 'opportunity'],

  // --- Tracks: a posting title must contain one of these words (whole words; the code decides the track)
  tracks: {
    BA:    ['business analyst', 'data analyst', 'product analyst', 'commercial analyst',
            'marketing analyst', 'pricing analyst', 'pricing associate',
            'data consultant', 'ai analyst',
            // bare 'analytics' narrowed; market intelligence added
            'commercial analytics', 'sales analytics', 'marketing analytics', 'business analytics', 'product analytics', 'revenue analytics', 'growth analytics', 'customer analytics',
            'market intelligence analyst', 'market intelligence'],
    GTM:   ['gtm engineer', 'go-to-market', 'go to market', 'gtm', 'revops', 'revenue operations', 'sales operations', 'sales ops', 'growth operations', 'marketing operations', 'crm analyst', 'sales analyst',
            'gtm operations', 'commercial operations', 'partnerships associate', 'crm operations', 'hubspot operations', 'salesforce operations',
            'revenue analyst', 'sales strategy',
            'gtm systems', 'revenue systems', 'sales systems', 'marketing automation', 'growth analyst', 'associate solutions engineer', 'associate solutions consultant',
            'revops consultant',
            'ai automation', 'ai operations', 'ai implementation', 'ai solutions', 'ai agent', 'ai agents', 'agentic', 'workflow automation', 'ai deployment', 'ai adoption',
            'ai enablement', 'partnerships executive',
            'automation engineer', 'ai and automation', 'automation specialist',   // automation titles are GTM
            'gtm analyst', 'gtm strategy', 'go-to-market strategy', 'go to market analyst', 'automation analyst', 'ai specialist'],   // score-v46 (22:51)
    STRAT: ['strategy associate', 'strategy analyst', 'strategy & operations', 'strategy and operations', "founder's office", 'founders office', 'business operations', 'bizops',
            'strategy and program', 'strategy & program', 'product operations',
            'associate consultant', 'consulting analyst', 'consulting associate', 'business consultant', 'management consultant', 'strategy consultant', 'transformation analyst',
            'advisory analyst', 'advisory associate', 'ai strategy', 'ai transformation'],
    PRODUCT: ['associate product manager', 'apm', 'junior product manager', 'product manager', 'product analyst', 'product associate', 'product operations', 'ai product'],
    // exactly these SALES titles (SDR, BDR, inside sales and sales representative titles are held: sdr_bdr_words)
    SALES: ['account manager', 'key account manager', 'corporate account manager', 'account management specialist', 'account executive', 'business development manager',
            'saas sales', 'tech sales']
  },
  // at a company whose Sector names consulting, a plain "consultant", "analyst" or "associate" title counts too. Its
  // track comes from the words around it (first match); otherwise STRAT. Titles with these senior words are not taken this way
  // (the senior and years rules apply to the rest: "Senior Consultant" goes through the years rule).
  consulting_titles: {
    sector_words: ['consulting', 'consultancy'],
    titles: ['consultant', 'analyst', 'associate'],
    not_words: ['manager', 'director', 'partner', 'principal', 'head', 'lead', 'vp', 'vice president', 'chief'],
    by_words: [['BA', ['technology', 'tech', 'data', 'risk']], ['GTM', ['crm', 'salesforce', 'hubspot', 'revops']]],
    otherwise: 'STRAT'
  },
  // a title with one of these phrases gets this track, whatever else it matches ("Sales Strategy Analyst" also matches
  // STRAT's "strategy analyst")
  // an Account Executive title is SALES even when it also has STRAT or GTM words ("Founding Account Executive (AI Transformation)")
  title_track_first: [['sales strategy', 'GTM'], ['account executive', 'SALES']],   // business systems analyst no longer targeted
  // the order the tracks are ranked in: which roles are scored first at a company, which role a
  // company keeps, which reach Pipeline first, and who gets Hunter credits and drafts first. score-v17: the last track
  // here (SALES) comes after every other track whatever the tier; the others go by tier, then this order, then fit.
  track_priority: ['GTM', 'BA', 'STRAT', 'PRODUCT', 'SALES'],
  // SDR and BDR titles are held in every market (Holds: "SDR/BDR excluded"). Business Development Manager, Account
  // Executive and Account Manager titles are not. Your own Job Links are not held.
  sdr_bdr_words: ['sales development', 'business development representative', 'business development rep', 'business development associate', 'sdr', 'sdrs', 'bdr', 'bdrs',
                  'sales representative', 'sales rep', 'inside sales'],
  // SALES cap: at most one in one_in of a run's new Pipeline rows is SALES (rounded down, at least min). The others go to
  // Holds ("SALES cap: wait for next run") and come back on a later run while they are within freshness_days.
  sales_cap: { one_in: 3, min: 1 },
  // SALES-track roles (AE / AM / KAM / BD) only in these markets; elsewhere held "SALES track: Gulf only"
  sales_track_markets: ['UAE', 'Saudi Arabia', 'Qatar'],
  // admin titles are held in every market ("Admin role: not a target"); CRM and RevOps
  // admin titles that fit the tracks (ok_titles) are kept. Your own Job Links are kept with a note.
  // a plain Product Manager title only at a dream target (dream_targets); these titles count everywhere
  product_manager_dream_only: { words: ['product manager'], keep: ['associate product manager', 'junior product manager', 'apm', 'product analyst', 'product associate', 'product operations', 'ai product'],
    reason: 'Product Manager: only at dream targets' },
  admin_hold: { words: ['administrator', 'admin', 'administrative', 'administration assistant'], reason: 'Admin role: not a target',
    ok_titles: ['salesforce administrator', 'salesforce admin', 'hubspot administrator', 'hubspot admin', 'crm administrator', 'crm admin',
      'revops administrator', 'revenue operations administrator', 'sales operations administrator', 'marketing operations administrator'] },
  // UK Skilled Worker salary figures (GBP a year), a flag only: a UK role whose stated yearly pay is under
  // new_entrant gets "Salary below the Skilled Worker new-entrant rate"; from new_entrant to under general, "only meets the new-entrant rate"
  uk_salary_check: { new_entrant: 33400, general: 41700 },
  // the UK job code check. A UK role is shortlisted only when its likely occupation code (SOC 2020, read from the
  // posting's duties, never the title alone) is in Table 1 of Appendix Skilled Occupations (RQF 6 or above) or on the Temporary
  // Shortage List. Three layers: title rules in code (title_rules), the duties check in the scoring call, an independent second
  // check by another model before a role can be a pick. Official data in src/data/uk_soc.json (tools/uk_official_data.py, daily).
  // Every label says "likely": the employer chooses the code. Other markets are not touched.
  uk_job_code: {
    enabled: false,   // true: UK roles must look sponsorable for a new Skilled Worker applicant (see the comment above)
    markets: ['UK'],
    new_entrant: false,            // the candidate qualifies for new-entrant rates: a code's minimum is its new-entrant rate
    core_lane: {                  // first choice: automation and GTM engineering
      codes: ['2134', '2139', '2133'],   // 2133 counts as core only from a core title
      locations_first: ['London'],
      // inside the core lane, at the same fit, a 2134 or 2139 role ranks above a 2133 one. From the
      // SSC "AI Experimental" mapping (Skills England, v1.0.0, 27 Apr 2026): AI development skill scores weighted by skill importance,
      // highest for 2134/03 (21.1), 2134/02 (18.1) and 2139/01 (17.3). A tie-break only, never a gate or a score.
      tie_break: ['2134', '2139', '2133'],
      any_industry: true
    },
    tsl_lane: true,               // Data Analyst 3544 and 3133 (Temporary Shortage List)
    tsl_daily_max: 4,             // at most 4 of the daily picks
    uk_finance_lane: true,        // 2422: credit risk, credit and commercial finance analyst only
    finance_daily_max: 2,
    uk_sales_lane: true,          // Account Manager, Key Account Manager, Business Development Manager (3556) only
    sales_daily_max: 2,           // ranked last
    borderline_in_picks: 0,       // a Borderline role never counts in the daily picks
    borderline_list_max: 3,       // shown in today.md for your own call
    likely_min: 0.7,              // 14 Dec: a first-check confidence under this is named in the note (never blocks)
    strict_min: 0.8,              // core or mixed titles, a 3556 role, or a title whose ONS index entry is RQF 3-5
    share_min: 50,                // 14 Dec: a share of duties under this is named in the note (never blocks)
    second_check: true,           // the independent second check (another model) before a UK role can be a pick
    second_check_min_fit: 80,     // ... for roles that could be picks (fit at least this), and always when the first check's code does not clear (14 Dec)
    pay_floor: 33400,             // the general new-entrant salary floor (GBP a year, basic pay only)
    salary_minimum_note: true,    // the pay notes replace uk_salary_check's two lines for UK roles with a code
    // the Skills Classification Explorer API (personal key in the n8n credential "SSC Explorer API", on since 12 Dec); daily_max stays under its 100 a day
    ssc_api: { enabled: true, daily_max: 80, semantic_max: 40 },
    // a posting that places you at a client of the company (a consultancy placing its hire on a
    // client's programme, "on behalf of our client", "Client Industry: ...") is held "UK: placed at a client": the Skilled Worker
    // guidance (SW 5.6) does not let a sponsor assign a sponsored worker to a third party as contract labour. client_placement above
    // and these UK patterns count; client_placement_exempt firms (their own consulting staff) never do.
    placement_hold: true,
    placement_patterns: ['\\bconsultancy\\s+(?:focused\\s+on\\s+)?providing\\s+(?:specialist\\s+)?talent\\b', '\\bclient\\s+industry\\s*:',
      '\\bjoin\\s+an?\\s+(?:major|large[- ]scale|global|leading|high[- ]profile)\\s+(?:[\\w-]+\\s+){0,4}?(?:programme|program|project)\\s+(?:within|at|for)\\s+(?:a|an|one\\s+of)\\s+(?:the\\s+)?(?:leading|major|global|large|top|tier[- ]1|international|well[- ]known)\\b',
      '\\bconsultancy\\s+seeking\\s+an?\\s+[^.]{0,120}?\\bto\\s+support\\s+an?\\s+[^.]{0,80}?\\b(?:transformation|programme|program)\\s+(?:within|at|for)\\s+(?:the|a|an)\\s+[^.]{0,40}?\\b(?:sector|bank|client|organisation|organization)\\b'],
    // title rules: [title words (| between), class, likely codes, options]; the first rule that matches wins, so the specific
    // ones come first. Classes: hard_hold (held without a model call), core, tsl, mixed (the duties decide), rqf6 (still checked).
    // options: lane (finance / sales: only while that lane is on), if (a word that must also be in the title), unless (a word
    // that must not be). A UK title that matches no rule is mixed.
    title_rules: [
      ['database administrator|database admin', 'tsl', ['3133']],
      ['junior data analyst|data analyst', 'tsl', ['3544']],
      ['junior|graduate|trainee|apprentice|intern', 'hard_hold', ['3552'], { if: ['sales', 'account', 'business development', 'saas', 'telesales'] }],
      ['sales development representative|business development representative|sdr|bdr|sales representative|sales rep|inside sales|telesales|lead generation', 'hard_hold', ['3552']],
      ['business development executive|business development associate|account executive|sales executive|sales associate|sales consultant|sales advisor|sales adviser', 'hard_hold', ['3552']],
      ['account management specialist|sales coordinator|sales administrator|account coordinator', 'hard_hold', ['3552']],
      ['saas sales|tech sales', 'hard_hold', ['3552'], { unless: ['manager'] }],
      ['partnerships executive|partnerships associate|partnership executive|partnership associate', 'hard_hold', ['3552']],
      // marketing automation and market intelligence (analyst) titles are mixed: both checks read their duties
      ['marketing executive|marketing coordinator|marketing assistant|growth hacker|crm coordinator', 'hard_hold', ['3554'], { unless: ['marketing automation', 'market intelligence'] }],
      ['customer success|business systems analyst|business support|project support', 'hard_hold', ['3549']],
      ['sales solutions engineer', 'hard_hold', ['3552']],   // a sales role under an engineer title
      ['gtm engineer|go to market engineer|growth engineer|revenue engineer|revops engineer|revenue operations engineer|gtm systems engineer|ai automation engineer|automation engineer|automation developer|ai engineer|ai solutions engineer|ai agent engineer|agentic engineer|ai agents engineer|forward deployed engineer|solutions engineer|integration engineer|integrations engineer|workflow automation|ai implementation|ai operations engineer|low code developer|no code developer|low code|no code|n8n|zapier|make com|clay', 'core', ['2134', '2133', '2139'],
        { unless: ['plc', 'plant', 'industrial', 'manufacturing', 'scada', 'robotics', 'controls', 'mechanical', 'electrical', 'hvac', 'building', 'test', 'qa', 'quality', 'network', 'infrastructure', 'devops', 'process automation'] }],   // PLC / plant automation: off-track, the engineer rule
      ['coordinator|administrator|assistant|officer', 'hard_hold', ['3549']],
      ['sales development manager', 'mixed', ['3556', '3552']],
      ['credit risk analyst|credit analyst|commercial finance analyst', 'rqf6', ['2422'], { lane: 'finance' }],
      ['key account manager|strategic account manager|corporate account manager|senior account manager|account manager|business development manager|sales manager', 'rqf6', ['3556'], { lane: 'sales' }],
      ['technical business analyst|it business analyst', 'rqf6', ['2133']],
      ['business analyst|commercial analyst|associate consultant|consulting analyst|consulting associate|business consultant|management consultant|strategy consultant|data consultant|transformation analyst|advisory analyst|advisory associate', 'rqf6', ['2431', '2139']],
      ['pricing analyst', 'rqf6', ['2422', '2431']],
      ['marketing analyst|risk analyst', 'rqf6', ['2434', '2431']],
      ['associate product manager|junior product manager|product manager|apm', 'rqf6', ['2132', '3556']],
      ['ai strategy|ai strategist|ai transformation|ai adoption', 'rqf6', ['2431']],
      ['ai solutions|solutions consultant', 'rqf6', ['2133']],
      ['revops consultant|revenue operations consultant|consultant', 'rqf6', ['2431', '2139']],
      ['revenue operations|revops|sales operations|sales analyst|gtm operations|gtm analyst|go to market analyst|gtm systems|revenue systems|sales systems|business operations|bizops|product operations|product analyst|marketing operations|commercial operations|growth operations|growth analyst|crm analyst|hubspot|salesforce|strategy and operations|strategy analyst|strategy associate|founder s office|founders office|revenue analyst|analytics|ai', 'mixed', ['2431', '2133', '3544', '3549']]
    ],
    // the codes' names for the hold text before scoring (Appendix Skilled Occupations; test/check_uk_job_code.mjs checks they match)
    hold_titles: { '3552': 'Business sales executives', '3554': 'Advertising and marketing associate professionals', '3549': 'Business associate professionals not elsewhere classified', '3543': 'Project support officers' },
    // the duties check's candidate codes and, for each likely code, its nearest rivals (their SSC tasks go in the prompt)
    candidates: ['2431', '2133', '2134', '2139', '2132', '2422', '2432', '2433', '2434', '2440', '3556', '3544', '3549', '3554', '3552', '3543', '3133', '4151', '7'],
    rivals: { '2431': ['3549', '3544'], '2133': ['3544', '3549'], '2134': ['3544', '3549'], '2139': ['3549'], '2132': ['3556'], '2422': ['3544'], '2434': ['3554'], '3556': ['3552'], '3544': ['2433', '2431'] },
    // the UK sales checker (3556): the posting must show at least two of these, and not be mainly the SDR work below
    sales_signals: {
      accounts: ['own a portfolio', 'portfolio of accounts', 'named accounts', 'own accounts', 'territory', 'revenue target', 'sales target', 'quota', 'book of business', 'key accounts', 'grow accounts', 'account growth'],
      senior_buyers: ['c-suite', 'c suite', 'senior stakeholders', 'senior decision makers', 'decision-makers', 'executive stakeholders', 'board level', 'senior buyers', 'procurement'],
      forecasting: ['forecast', 'account plan', 'account planning', 'pipeline management'],
      strategy: ['sales strategy', 'commercial strategy', 'go-to-market strategy', 'account strategy', 'shape the strategy', 'pricing strategy', 'negotiat'],
      manages: ['manage a team', 'line manage', 'mentor', 'coach', 'train the team', 'lead a team', 'team of']
    },
    sdr_work: ['cold call', 'cold-call', 'book meetings', 'booking meetings', 'book appointments', 'set appointments', 'lead qualification', 'qualify leads', 'qualifying leads', 'outbound prospecting', 'generate leads', 'lead generation', 'scripted demo', 'meetings for the account executives', 'meetings for our account executives', 'dials']
  },
  // UK pay benchmark, a Notes line on each UK role only (never a score, pick or sponsor change). Official
  // figures: ONS ASHE Table 14.7a (full-time annual gross pay by SOC 2020) and the gov.uk going rates, in src/data/uk_pay.json
  // (refresh with tools/uk_pay_update.py; --check once a month says when a new edition is out).
  uk_pay: {
    enabled: true,
    // title words -> four-digit SOC 2020 code; the first rule that matches the title wins. Edit freely.
    soc_rules: [
      ['gtm engineer|go-to-market engineer|revops engineer|automation engineer|solutions engineer|business systems|systems analyst|it business analyst|salesforce|hubspot|crm analyst', '2133'],
      ['market intelligence|intelligence analyst|research analyst', '2434'],
      ['marketing automation|marketing operations|campaign', '3554'],
      ['data analyst|reporting analyst|insights|product analyst|analytics', '3544'],
      ['revenue operations|revops|sales operations|commercial operations|sales strategy|revenue analyst|gtm analyst|automation specialist|automation analyst|ai specialist', '3549'],
      ['product manager|product owner', '2132'],
      ['account manager|account executive|business development', '3556'],
      ['business analyst|strategy|consultant|associate', '2431']
    ],
    soc_by_track: { GTM: '3549', BA: '2431', STRAT: '2431', PRODUCT: '2132', SALES: '3556' },   // when no title rule matches
    own_min_postings: 10,   // add the agent's own figure when at least this many postings back it
    own_days: 90            // ... from postings it collected in this many days (same track, UK)
  },
  // Track keywords match whole words, ignoring case, brackets and punctuation ("&" counts as "and"): "Risk (Data) Analyst"
  // matches both "risk data analyst" and "risk analyst".
  // Titles held before scoring (a Holds row with the reason): a senior word together with one of the subjects, at a
  // company whose Track Fit covers the track. Associate, junior and analyst product titles (junior_product_titles) are never held.
  senior_holds: [
    { track: 'PRODUCT', words: ['senior', 'sr', 'lead', 'principal', 'staff', 'head of', 'director', 'group', 'vp', 'vice president', 'chief'],
      subjects: ['product manager', 'product management', 'product lead', 'product owner', 'product operations', 'head of product', 'director of product', 'product director'],
      reason: 'Senior product title: you target 0-3 years' },
    { track: 'SALES', words: ['lead'], subjects: ['account manager'], reason: 'Lead account manager title: you target 0-3 years' }   // senior and sr go through the years rule
  ],
  junior_product_titles: ['associate product manager', 'apm', 'junior product manager', 'product associate', 'product analyst'],
  // SALES roles are looked for at companies whose Track Fit is GTM, SALES or Multiple
  track_fit_adds: { GTM: ['SALES'] },
  // CV Version for Tier B: every track has its own master CV (BA, GTM, STRAT, SALES, PRODUCT); a word in the title
  // can point to another track's master (a product analyst uses the BA CV)
  cv_master_by_title: { PRODUCT: { 'product analyst': 'BA' } },
  // a track without its own proof point in fallback_proof uses another's
  proof_track: {},
  // words in a contact's LinkedIn headline that put them in the role's own function (preferred over a more senior
  // person in a neighbouring team or another country)
  contact_functions: {
    BA:    ['risk', 'analytics', 'data science', 'data scientist', 'insights', 'business intelligence', 'bi', 'reporting', 'fraud', 'credit'],
    GTM:   ['sales operations', 'sales ops', 'revops', 'revenue operations', 'growth', 'gtm', 'go-to-market', 'marketing operations'],
    STRAT: ['strategy', "founder's office", 'founders office', 'chief of staff', 'business operations', 'bizops', 'corporate development'],
    SALES: ['sales', 'account management', 'business development', 'partnerships', 'commercial'],
    PRODUCT: ['product', 'product management', 'product manager', 'product analytics', 'product operations']
  },
  // Contact choice: a contact the agent finds must be in the role's own team and region. The team comes from
  // the role title (first match below, else the track); a contact whose headline names another team, or a region that
  // does not cover the role's market, is not used. No good match = no contact (look on LinkedIn yourself).
  contact_teams: {
    sales_development: ['sales development', 'business development representative', 'sdr', 'bdr', 'inside sales', 'lead generation', 'pipeline generation'],
    new_business: ['account executive', 'new business', 'sales manager', 'sales director', 'head of sales', 'vp sales', 'vice president of sales', 'regional vice president', 'rvp',
                   'managing director', 'country manager', 'general manager', 'commercial director', 'enterprise sales', 'mid market', 'mid-market', 'smb sales', 'business development manager'],
    account_management: ['account management', 'account manager', 'key account', 'key accounts', 'customer growth', 'customer success', 'client success', 'client services', 'partner manager'],
    revops: ['revenue operations', 'revops', 'sales operations', 'sales ops', 'gtm operations', 'go-to-market operations', 'commercial operations', 'gtm engineer'],
    strategy: ['strategy', 'business operations', 'bizops', 'chief of staff', "founder's office", 'corporate development'],
    analytics: ['analytics', 'business intelligence', 'bi', 'insights', 'data science', 'reporting', 'business analyst', 'commercial analyst', 'commercial finance', 'pricing',
                'head of data', 'data and analytics', 'data & analytics', 'data analyst', 'data analysis', 'chief data officer', 'finance', 'fp&a', 'financial planning', 'transformation', 'change'],
    product: ['product manager', 'product management', 'head of product', 'product lead', 'product director', 'product operations'],
    marketing: ['marketing', 'brand', 'growth marketing', 'demand generation', 'communications'],
    technical: ['solutions engineer', 'sales engineer', 'solutions consultant', 'technical account', 'engineering', 'software engineer', 'support']
  },
  // recruitment agencies (the employer is not named). UK: held "Recruitment agency: employer unknown"; elsewhere Tier B at most
  agencies: {
    mass_posting_min: 3,   // the same title and near-identical text from this many companies or places in one run = 'agency mass posting' (a Notes flag)
    names: ['Michael Page', 'Page Personnel', 'PageGroup', 'Hays', 'Robert Half', 'Robert Walters', 'Reed', 'Randstad', 'Adecco', 'Manpower', 'ManpowerGroup', 'Harvey Nash',
      'La Fosse', 'Jumpstart', 'Hudson', 'Morgan McKinley', 'Frank Recruitment Group', 'Nigel Frank', 'Tenth Revolution Group', 'Tiger Recruitment', 'Cooper Fitch', 'BAC Middle East',
      'Charterhouse', 'Hanson Search', 'Oliver James', 'Sanderson', 'Spencer Ogden', 'Gattaca', 'SThree', 'Huxley', 'Computer Futures', 'Harnham', 'Venquis', 'Salt', 'Investigo',
      'Goodman Masson', 'Finstorm Placement Services', 'MaxAd Fixed Fee Recruitment', 'Search Recruitment', 'Kforce', 'Korn Ferry', 'Heidrick & Struggles', 'Antal', 'Lucas Group',
      'Talent International', 'Xpertise Recruitment', 'Hydrogen Group', 'Nicholson Glover', 'Pure Search', 'Stott and May', 'Burns Sheehan', 'Understanding Recruitment',
      'Akkodis', 'Advanced Resource Managers', 'DSJ Global',
      'eir business talent', 'eir evo talent', 'itContracting', 'HR Ways', 'TALENTMATE', 'Connexus Recruit',
      'Swisslinx', 'Infinity Quest', 'Wave Visas', 'CFO Insights', 'United Media', 'Private Equity Insights',
      'E-Solutions', 'Centre People Appointments', 'iXceed Solutions', 'Arrows', 'Arrows Group'],   // IT staffing firms posting for unnamed clients (planner skips)   // iXceed Solutions, Arrows (planner skips)
        // lead-generation posters (dozens of near-identical ads a run)   // Swisslinx (all regions), Infinity Quest, Wave Visas (immigration go-betweens)
   // TALENTMATE (job board posting for Veremark), Connexus Recruit   // HR Ways (Pakistan); Jumpstart is a graduate marketplace (employer named later)   // eir's IT recruitment arm (ads say "with our client")
    name_words: ['recruitment', 'recruiting', 'recruiters', 'staffing', 'search', 'resourcing', 'headhunting', 'headhunters', 'talent solutions', 'personnel', 'placement', 'placements', 'executive search',
      'immigration', 'visa', 'visas'],   // immigration and visa go-betweens
    name_patterns: ['\\bconsultants?\\s+in\\s+[A-Za-z]'],   // "... Consultants in Delhi"
    not_names: ['Visa'],   // Visa the payments company (alone, or with company or place words only) is never an agency
    // a job code in the title ("Business Analyst (20359)", "Ref: BA-1234") together with a fixed contract length
    // ("Contract: 6 months", "6-month contract") or a day rate in the text is an agency posting for a client
    code_contract: {
      title_code: ['\\(\\s*(?:ref|req|job|id)?\\s*[#:.]?\\s*[A-Z]{0,4}-?\\d{4,}\\s*\\)', '\\b(?:ref|req|job\\s*(?:code|id|ref))\\s*[#:.]?\\s*[A-Z]{0,4}-?\\d{3,}\\b'],
      contract: ['\\bcontract(?:\\s+(?:length|duration|term))?\\s*[:-]\\s*\\d+\\s*(?:\\+\\s*)?months?\\b', '\\b\\d+[- ]?months?\\s+(?:rolling\\s+|initial\\s+)?contract\\b'],
      day_rate: ['\\bday\\s+rate\\b', '\\bdaily\\s+rate\\b', '[£$€]\\s?\\d[\\d,]*\\s*(?:-\\s*[£$€]?\\s?\\d[\\d,]*\\s*)?(?:per\\s+day|\\/\\s*day|p\\/?d)\\b', '\\b(?:inside|outside)\\s+ir35\\b']
    },

    title_patterns: ['\\b(?:at|for|with|join)\\s+(?:a|an)\\s+(?:(?:vc|pe)[- ])?(?:backed|funded|leading|fast[- ]growing|growing|global|top|well[- ]funded|series\\s+[a-e]|award[- ]winning|high[- ]growth|innovative|established)\\b[^,(]*',
      '\\bat\\s+(?:(?:vc|pe)[- ])?(?:backed|funded)\\b[^,(]*', '\\b(?:for|with)\\s+(?:our|a|an)\\s+client\\b'],
    text_patterns: ['\\b(?:our|my)\\s+client(?:\\s+is|\\s+are|,|\\s+(?:is\\s+)?(?:looking|seeking|hiring|searching|based))\\b', '\\bon\\s+behalf\\s+of\\s+(?:our|a|an|one of our)\\s+(?:\\w+\\s+){0,3}clients?\\b',
      '\\bwe\\s+are\\s+(?:exclusively\\s+)?(?:partnering|partnered|working)\\s+with\\s+(?:a|an)\\s+(?:\\w+\\s+){0,4}(?:company|business|scale-?up|start-?up|firm|organisation|organization|brand)\\b',
      '\\bwe\\s+are\\s+recruiting\\s+(?:for|on behalf of)\\s+(?:a|an|our)\\b']
  },
  // never a contact (retail floor and store titles), and titles that pass for any role (a founder hires for everything)
  // a contact's LinkedIn subtitle with none of these words is a tagline, not a job title ("Let's talk about AI in
  // recruiting"): the role-first picker skips such a person, and a contact kept anyway gets Contact Check "Check: no job title shown"
  contact_title_words: ['analyst', 'manager', 'head', 'director', 'lead', 'leader', 'recruiter', 'sourcer', 'partner', 'founder', 'co-founder', 'ceo', 'cfo', 'coo', 'cto', 'cro', 'cmo',
    'vp', 'vice president', 'president', 'chief', 'officer', 'engineer', 'specialist', 'executive', 'coordinator', 'associate', 'consultant', 'owner', 'principal',
    'advisor', 'adviser', 'administrator', 'architect', 'scientist', 'developer', 'designer', 'strategist', 'controller', 'accountant', 'hrbp', 'generalist',
    'representative', 'supervisor', 'intern', 'evp', 'svp', 'avp', 'gm', 'md', 'managing', 'acquisition', 'talent', 'operations', 'ops', 'programme', 'program'],
  contact_exclude_titles: ['sales associate', 'boutique', 'store', 'stores', 'cashier', 'retail associate', 'shop', 'client advisor', 'sales advisor', 'floor manager', 'visual merchandiser'],
  // who gets the note: the hiring manager or poster first, then one person in the role's own team (a note for both when
  // both pass); a recruiter only when neither passes, except in these markets, where a recruiter for the market may come first
  contact_order: { second_contact: true, recruiter_first_markets: ['UAE', 'Saudi Arabia', 'Qatar', 'Oman'] },
  contact_any_team: ['founder', 'co-founder', 'cofounder', 'ceo', 'chief executive'],
  // never a contact for a commercial or analyst role: legal, engineering, finance, or HR outside recruiting.
  // A group is allowed when the role's own title names it (a GTM Engineer may ask an engineer).
  contact_never: {
    legal: ['legal', 'counsel', 'lawyer', 'solicitor', 'paralegal', 'attorney', 'compliance officer'],
    engineering: ['engineer', 'engineering', 'developer', 'devops', 'sre'],
    finance: ['finance', 'accountant', 'accounting', 'fp&a', 'controller', 'treasury', 'payroll'],
    hr: ['hr', 'hrbp', 'human resources', 'people partner', 'people and culture', 'people & culture', 'human capital', 'employee relations', 'learning and development']
  },
  contact_never_role_words: { engineering: ['engineer', 'engineering', 'developer', 'technical'], finance: ['finance', 'financial', 'fp&a'], legal: ['legal'], hr: ['hr', 'people'] },
  // teams a role's contact may come from: the role's own team, plus these (sales leaders hire SDRs)
  contact_team_ok: { sales_development: ['new_business'], account_management: ['new_business'], analytics: ['strategy', 'revops'], revops: ['strategy'], strategy: ['analytics'] },
  // the team when the title names none: by track
  contact_team_by_track: { BA: 'analytics', GTM: 'revops', STRAT: 'strategy', SALES: 'new_business', PRODUCT: 'product' },
  // regions a contact's headline may name, and the markets each covers (Other roles: the label from remote_limited)
  contact_regions: [
    [['emea'], ['UAE', 'Saudi Arabia', 'Qatar', 'Oman', 'UK', 'Ireland', 'Netherlands', 'Pakistan', 'Remote']],
    [['mena', 'middle east', 'gcc', 'gulf', 'gcc region'], ['UAE', 'Saudi Arabia', 'Qatar', 'Oman', 'Pakistan', 'Remote']],
    [['europe', 'uk&i', 'uki', 'northern europe', 'north europe'], ['UK', 'Ireland', 'Netherlands', 'Remote']],
    [['benelux'], ['Netherlands']],
    [['dach', 'nordics', 'southern europe', 'south europe', 'iberia', 'france', 'italy', 'germany', 'cee'], []],
    [['amer', 'americas', 'north america', 'latam', 'na'], ['US', 'Canada', 'the Americas']],
    [['apac', 'asia pacific', 'anz', 'japan', 'apj'], ['Australia', 'New Zealand', 'APAC']]
  ],
  track_names: { BA: 'Business Analyst', GTM: 'GTM Engineer / RevOps', STRAT: 'Strategy & Operations', SALES: 'Sales / Account Management', PRODUCT: 'Product Management' },   // used in drafts
  // a title with any of these (whole words) is dropped from every track
  exclude_title_keywords: ['intern', 'internship', 'trainee', 'graduate program', 'graduate programme', 'graduate scheme', 'builders program', 'werkstudent',
                           'graduate training', 'graduate development', 'rotational program', 'rotational programme',
                           'vice president', 'vp', 'director', 'head of', 'principal', 'senior manager',
                           'customer success',   // customer success roles are not targeted
                           'forward deployed', 'deployment strategist', 'recruiter', 'talent acquisition', 'talent partner',   // score-v19
                           'grad', 'architect',   // "Grad" = graduate programme; architect titles are not targeted
                           'leader', 'leaders',   // business development leader, team leader, practice leader
                           'graduate associate', 'graduate associates', 'graduate analyst programme', 'graduate intake',   // graduate schemes (Larkspur Health)
                           // BI roles are not a target (titles only; Power BI stays a skill)
                           'bi analyst', 'bi developer', 'bi engineer', 'bi specialist', 'bi lead', 'bi consultant', 'business intelligence', 'power bi developer',
                           'bi data analyst', 'bi reporting analyst', 'power bi analyst', 'reporting analyst', 'insights analyst',   // BI-adjacent, not targeted
                           // titles no longer targeted
                           'financial analyst', 'commercial finance', 'pricing manager', 'risk analyst', 'risk advisory', 'business systems analyst', 'technology consultant', 'technology analyst',
                           'junior data engineer', 'associate data engineer', 'analytics engineer', 'data associate', 'salesforce consultant', 'salesforce functional consultant', 'crm functional consultant',
                           'hubspot consultant', 'crm consultant', 'deal desk', 'corporate development', 'deals analyst'],   // graduate schemes (Larkspur Health)
  exclude_intake_year: true,      // a title naming a future year ("Technical Consultant 2027") is a graduate or intake scheme: dropped   // business development leader, team leader, practice leader: like head and director
  // a title with "engineer" is dropped unless it is one of these (whole words, brackets and punctuation ignored)
  engineer_titles_ok: ['gtm engineer', 'go to market engineer', 'go to market gtm engineer', 'gtm go to market engineer', 'revops engineer', 'revenue operations engineer',
                       'associate solutions engineer',
                       // automation engineer titles (GTM); software, ML, data, platform and devops engineers stay out
                       'automation engineer', 'ai automation engineer', 'ai and automation engineer', 'ai & automation engineer', 'workflow automation engineer',
                       'gtm automation engineer', 'revops automation engineer', 'marketing automation engineer', 'business automation engineer'],
  // an automation title with one of these words is test, QA, industrial or software automation, not GTM: dropped
  automation_not_gtm: ['test', 'testing', 'qa', 'quality', 'sdet', 'plc', 'scada', 'industrial', 'process', 'controls', 'control systems', 'manufacturing', 'robotics',
                       'robotic', 'mechanical', 'electrical', 'building', 'network', 'infrastructure', 'cloud', 'devops', 'software', 'embedded', 'firmware', 'hardware', 'it automation'],
  // at a target whose Sector says consulting, tax, audit and assurance titles are not taken (off-track);
  // SAP, SOC, cyber/security and compliance/AML/KYC/regulatory titles too
  consulting_skip_words: ['tax', 'audit', 'assurance', 'sap', 'soc', 'cyber', 'cybersecurity', 'security', 'compliance', 'aml', 'kyc', 'regulatory', 'grc', 'governance, risk', 'risk and compliance'],   // 27 Nov pm2: GRC titles
  // a title with "product" never takes GTM through these AI words alone; it goes to PRODUCT or nothing
  gtm_ai_words: ['ai automation', 'ai operations', 'ai implementation', 'ai solutions', 'ai agent', 'ai agents', 'agentic', 'workflow automation', 'ai deployment', 'ai adoption', 'ai enablement'],
  // Google results that are a search or listing page, not one posting: ignored (title or link)
  listing_page_patterns: ['\\bjobs\\s+(in|at|for|near)\\b', '\\bjobs\\s*(\\(|$)', '^\\s*careers?\\s*(at\\b|[|–-]|$)', '\\bcareers\\s*(page)?\\s*$', '^\\s*\\d[\\d,]*\\+?\\s.*\\b(jobs|vacancies|openings)\\b',
                          '\\b\\d+\\s+(vacancies|openings|open positions)\\b', '\\bjob vacancies\\b', '\\bjobs and careers\\b'],
  listing_link_patterns: ['/q-[^/]*-jobs\\.html', '-jobs-in-', '/jobs-in/', '/jobs/search', '/jobs\\?', '/search\\?', '/browse'],
  // ...but a link with a job ID in it is one posting (NaukriGulf's "...-jobs-in-dubai-...-jid-123456")
  listing_link_job_id: '(jid-|[-_/=])\\d{5,}',
  // ...unless the title also has one of these (APM programmes are kept even when called a program or programme)
  exclude_title_exceptions: ['associate product manager', 'apm'],

  // --- Eligibility blockers (keyword rules; these skip without an LLM call)
  eligibility_rules: {
    nationals_only: [
      '(uae|emirati|saudi|qatari|kuwaiti|omani|bahraini)\\s+nationals?\\s+only',
      'only\\s+(open\\s+to\\s+)?(uae|emirati|saudi|qatari)\\s+nationals?',
      '(emirati|saudi|qatari|omani)\\s+national(s|ity)?\\s+(is\\s+)?(required|mandatory)',
      'only\\s+(open\\s+to\\s+)?omani\\s+nationals?',
      '(emiratisation|emiratization|saudization|saudisation|qatarization|qatarisation|omanisation|omanization)\\s+(role|position|programme|program|opportunity)',
      'nationals\\s+only',
      // a title that names the nationality ("Assistant Manager (UAE National)", "SQL Analyst (Saudi National)")
      '\\(\\s*(uae|emirati|saudi|qatari|kuwaiti|omani|bahraini)\\s+nationals?\\s*\\)',
      '\\bfor\\s+(uae|emirati|saudi|qatari|omani)\\s+nationals\\b'
    ],
    no_sponsorship: [
      '(no|not|unable\\s+to|cannot|can\'t|do\\s+not|don\'t|will\\s+not|won\'t)\\s+(offer\\s+|provide\\s+|support\\s+)?(visa\\s+)?sponsor',
      'without\\s+(the\\s+need\\s+for\\s+)?(visa\\s+)?sponsorship',
      'must\\s+(already\\s+)?(have|hold)\\s+(the\\s+|a\\s+)?(full\\s+)?(right|authori[sz]ation|permit)\\s+to\\s+work',
      '(existing|valid|current)\\s+right\\s+to\\s+work'
    ]
  },

  // --- Fit rubric (the model gives points per criterion; code sums them). track_match and seniority_fit are
  //     decided in code: the title's track keywords above, and the title level or the years asked.
  //     skills_overlap and domain_relevance are the model's, guided per track by track_scoring below.
  rubric: [
    { key: 'track_match',      max: 30, guide: 'The role is one of the target tracks (Business Analyst; GTM Engineer / RevOps / Sales Ops; Strategy & Operations / Founder\'s Office; Sales / Account Management; Product Management) and its stated core work matches.' },
    { key: 'seniority_fit',    max: 25, guide: 'Stated years or title level fits about 3 years of experience plus a 2026 MSc. Full points if the stated requirement is 1 to 3 years, or no years are stated and the title is analyst, associate, executive, specialist, representative, a sales title or an associate or junior product title. 10 for a senior title, or a product manager title, with no years stated. Zero if neither years nor level is stated.' },
    { key: 'skills_overlap',   max: 25, guide: 'Share of the skills the posting asks for that the candidate profile shows. Count the stated requirements and the skills its main duties call for (for example negotiation, account planning or stakeholder work), not only a list of tools. Use the TRACK GUIDANCE for which profile facts count for this posting\'s track. Pro-rate. Zero only if the posting states neither requirements nor duties.' },
    { key: 'domain_relevance', max: 20, guide: 'The posting states a business context that fits the candidate\'s background for its track (see the TRACK GUIDANCE).' }
  ],
  // which parts of the profile count as matching skills and domain, per track (shown to the model per posting).
  // Name kinds of experience, not facts: the facts come only from the profile.
  track_scoring: {
    BA:      { skills: 'SQL, Python, Power BI, Tableau, advanced Excel, forecasting and pipeline reporting, requirements gathering, process mapping, stakeholder management', domain: 'B2B, SaaS, fintech, data or analytics' },
    GTM:     { skills: 'CRM work (HubSpot, Salesforce), pipeline reporting and forecasting, lead generation, sales and workflow automation (n8n, LLM APIs, Hunter, Serper), the full SaaS sales cycle', domain: 'B2B SaaS, revenue or sales operations, go-to-market' },
    STRAT:   { skills: 'market sizing, competitor and market analysis, ROI-led proposals, process mapping, stakeholder and C-suite work, building and running the n8n agent', domain: 'tech, start-up or scale-up, B2B' },
    SALES:   { skills: 'B2B account management, the full sales cycle, new business won, CRM (HubSpot, Salesforce), C-suite and senior client work, revenue and conversion results, pipeline management and forecasting, relationship management and negotiation', domain: 'B2B sales, SaaS or tech, fintech, marketplaces, merchant or partner accounts' },
    PRODUCT: { skills: 'data analysis (SQL, Python, Power BI), requirements gathering, process mapping, market sizing, stakeholder work, building and shipping the n8n agent, customer and market insight from sales work', domain: 'tech products, SaaS, fintech, marketplaces or data' }
  },

  // --- Persona ladder: who to look for, per track, in order
  persona_ladder: {
    BA:    { hiring_manager: ['Head of Analytics', 'Analytics Manager', 'Head of Data', 'BI Manager', 'Insights Manager'], team_lead: ['Analytics Lead', 'Lead Data Analyst', 'BI Lead'], recruiter: ['Talent Acquisition', 'Recruiter', 'Talent Partner'] },
    GTM:   { hiring_manager: ['Head of Revenue Operations', 'RevOps Manager', 'Head of Sales Operations', 'Head of Growth'], team_lead: ['RevOps Lead', 'Sales Operations Lead', 'GTM Lead'], recruiter: ['Talent Acquisition', 'Recruiter', 'Talent Partner'] },
    STRAT: { hiring_manager: ['Chief of Staff', 'Head of Strategy', 'Head of Business Operations', 'COO'], team_lead: ['Strategy Lead', 'Business Operations Lead', 'Strategy Manager'], recruiter: ['Talent Acquisition', 'Recruiter', 'Talent Partner'] },
    PRODUCT: { hiring_manager: ['Head of Product', 'Group Product Manager', 'Director of Product', 'VP Product'], team_lead: ['Senior Product Manager', 'Lead Product Manager', 'Product Lead'], recruiter: ['Talent Acquisition', 'Recruiter', 'Talent Partner'] },
    SALES: { hiring_manager: ['Head of Sales', 'Sales Manager', 'Head of Account Management', 'Head of Business Development'], team_lead: ['Sales Team Lead', 'Account Management Lead', 'SDR Manager'], recruiter: ['Talent Acquisition', 'Recruiter', 'Talent Partner'] },
    founder: ['Founder', 'Co-Founder', 'CEO']   // used only for Target Companies rows with Startup = Y
  },
  // Search 1 covers the first group; only if it finds nobody plausible, search 2 runs once.
  ladder_search_groups: [['hiring_manager', 'team_lead'], ['recruiter', 'founder']],
  contact_check_pass: ['Verified', 'Likely'],  // contact_check prefixes that allow the email channel

  // --- People named in the posting ("Your recruiter: Jane Doe", or a linkedin.com/in link in the text)
  //     are searched and checked like a Contact's LinkedIn you paste yourself.
  read_posting_contacts: true,
  // Read LinkedIn job pages logged out (no account, no cookies): full description, posting age and the
  // "job poster" box. A few pages a day. If LinkedIn shows a sign-in wall, Google's copy is used instead.
  read_linkedin_pages: true,
  posting_contact_patterns: [
    '(?:your|the|our)?\\s*(?:recruiter|recruiting partner|talent (?:acquisition )?(?:partner|specialist|lead|manager|advisor)|hiring manager|point of contact|contact person)\\s*(?:for this role)?\\s*(?:is|:|-|–)\\s*([A-Z][\\p{L}\\u0027\\u2019-]+(?:\\s+[A-Z][\\p{L}\\u0027\\u2019-]+){1,2})',
    '(?:reach out to|questions\\?? contact|please contact|report(?:s|ing)? (?:directly )?to)\\s+([A-Z][\\p{L}\\u0027\\u2019-]+\\s+[A-Z][\\p{L}\\u0027\\u2019-]+(?:\\s+[A-Z][\\p{L}\\u0027\\u2019-]+)?)'
  ],
  posting_contact_stopwords: ['us', 'our team', 'human resources', 'talent acquisition', 'the team', 'hr team', 'people team', 'head of', 'the hiring', 'chief', 'vice president', 'director', 'manager', 'team', 'department'],

  // --- Hunter fallback: a Tier A role where Google found nobody. Free Email Count first; only if Hunter
  //     knows people in the right departments, a Domain Search (about 1 credit per person returned).
  //     Tier A contact lookups come first: it runs only if 2 credits of today's Hunter budget are left after them.
  //     Each person is then checked on Google like any other contact.
  hunter_domain_search: {
    enabled: true,
    daily_cap: 1,                 // roles per run
    limit: 2,                     // people per search (credits)
    departments: { BA: 'hr,it,finance,operations,management', GTM: 'hr,sales,operations,marketing,management', STRAT: 'hr,executive,management,operations', SALES: 'hr,sales,management', PRODUCT: 'hr,management,it,executive' }
  },

  // --- Discovery: a daily keyword search per market across job boards (through Google, via Serper).
  //     New roles go through the same filters and gates as your Target Companies. Serper's free allowance is
  //     a one-time 2,500 searches; these use about 10 a day.
  discovery: {
    enabled: true,
    max_companies_per_run: 3,     // new companies taken from discovery each run (within daily_company_cap; your own companies come first on a tie)
    recency: 'qdr:m',             // Google results from the past month; the board's own posting date then decides freshness (freshness_days)
    results_per_search: 10,
    // code decides what is one posting. A board link with a job ID is one; so is a link matching one of these
    // (other job sites). For any other link, the model's answer decides.
    posting_link_patterns: ['naukrigulf\\.com/.*-jid-\\d+', 'gulftalent\\.com/.*/jobs/[a-z0-9-]+-\\d+', 'bayt\\.com/.*/job/[a-z0-9-]+-\\d+', 'indeed\\.com/(viewjob|rc/clk)|[?&]jk=',
                            'welcometothejungle\\.com/.+/jobs/[a-z0-9_-]+', 'otta\\.com/jobs/[a-z0-9-]+', 'gtmepulse\\.com/jobs/[a-z0-9-]+', 'getcargo\\.ai/jobs/[a-z0-9-]+'],
    // names job sites show for a hidden employer: such a result is not added (Holds say so)
    placeholder_companies: ['global corporation', 'confidential', 'confidential company', 'leading company', 'a leading company', 'reputable company', 'well known company',
                            'top company', 'our client', 'a client', 'mnc', 'multinational company', 'private company', 'undisclosed', 'hiring company', 'company confidential', 'anonymous'],
    // job aggregators and staffing feeds are not employers: their roles are not added (discovery and job sources)
    aggregators: ['jobgether', 'jooble', 'lensa', 'jobleads', 'talent.com', 'ziprecruiter', 'careerjet', 'jobs via dice', 'dice', 'hiring cafe', 'hiringcafe',
                  'remote rocketship', 'jobright', 'jobright.ai', 'efinancialcareers', 'whatjobs', 'adzuna', 'simplyhired', 'glassdoor', 'indeed', 'bayt', 'gulftalent', 'naukrigulf'],
    // tilt each search towards tech companies (same number of searches): these words are added as one OR group,
    // as many as fit within Google's 32-word query limit. [] turns it off.
    tech_tilt_words: ['AI-native', 'SaaS', 'fintech', 'tech', 'AI', 'payments'],   // AI-native first
    // the public job boards the agent reads: a role found there is read again from the board itself (date, text)
    ats_sites: ['job-boards.greenhouse.io', 'boards.greenhouse.io', 'jobs.ashbyhq.com', 'jobs.lever.co', 'apply.workable.com'],
    // boards: 'ATS' = the ats_sites above. LinkedIn is not searched; LinkedIn job pages are read only from your own Job Links.
    // GTM titles first (GTM Engineer, RevOps, Sales Ops), then BA (with Data Analyst) and Strategy.
    // Still 9 searches (one per board group); every query stays within Google's 32 words.
    // when a query is over max_query_words, titles are cut in this order (a title that starts with each);
    // GTM Engineer and Revenue Operations are never cut. Then the tech words are added where they fit.
    cut_order: ['Market Intelligence', 'Automation Specialist', 'GTM Analyst', 'Data Analyst', 'Strategy', 'AI Automation', 'Marketing Automation', 'Business Analyst'],   // the new titles are cut first; Business Analyst last; GTM Engineer and Revenue Operations never
    // a search's board groups run on weekly_day only (0 = Sunday ... 1 = Monday), except the groups listed in its
    // `daily` (their positions in `boards`, from 0), which run every day: the Gulf boards, the GTM boards and Oman
    weekly_day: 1,
    searches: [
      { market: 'UAE', location: 'Dubai OR "Abu Dhabi" OR UAE', keywords: ['GTM Engineer', 'Revenue Operations', 'Sales Operations', 'Business Analyst', 'Data Analyst', 'Strategy Associate', 'Marketing Automation', 'AI Automation', 'Automation Specialist', 'GTM Analyst', 'Market Intelligence'],
        boards: ['ATS', ['bayt.com', 'gulftalent.com', 'naukrigulf.com', 'ae.indeed.com']], daily: [1] },
      { market: 'Saudi Arabia', location: 'Riyadh OR "Saudi Arabia"', keywords: ['GTM Engineer', 'Revenue Operations', 'Sales Operations', 'Business Analyst', 'Data Analyst', 'Strategy Associate', 'Marketing Automation', 'AI Automation', 'Automation Specialist', 'GTM Analyst', 'Market Intelligence'],
        boards: ['ATS', ['bayt.com', 'gulftalent.com', 'naukrigulf.com']], daily: [1] },
      { market: 'Remote', location: 'remote', keywords: ['GTM Engineer', 'Go-to-Market Engineer', 'RevOps Analyst', 'Revenue Operations', 'Sales Operations', 'Business Analyst', 'Data Analyst'],
        boards: ['ATS', ['gtmepulse.com/jobs', 'getcargo.ai/jobs']], daily: [1] },
      { market: 'Ireland', location: 'Ireland OR Dublin OR Netherlands OR Amsterdam', keywords: ['GTM Engineer', 'Revenue Operations', 'Sales Operations', 'Business Analyst', 'Data Analyst'],
        boards: ['ATS'] },
      { market: 'Qatar', location: 'Doha OR Qatar', keywords: ['GTM Engineer', 'Revenue Operations', 'Sales Operations', 'Business Analyst', 'Data Analyst', 'Marketing Automation', 'AI Automation', 'Automation Specialist', 'GTM Analyst', 'Market Intelligence'],
        boards: ['ATS'] },
      // Oman, one search over the job boards plus Bayt and GulfTalent (both list Oman roles)
      { market: 'Oman', location: 'Muscat OR Oman', keywords: ['GTM Engineer', 'Revenue Operations', 'Sales Operations', 'Business Analyst', 'Data Analyst', 'Strategy Associate'],
        boards: [['job-boards.greenhouse.io', 'boards.greenhouse.io', 'jobs.ashbyhq.com', 'jobs.lever.co', 'apply.workable.com', 'bayt.com', 'gulftalent.com']], daily: [0] },
      // 12 Dec 2026 (UK job code check; planner request of 12 Dec, section 3): the UK core lane first, then the other UK titles. The board-site query holds about five titles in 32 words: GTM Engineer, AI
      // Automation Engineer, Forward Deployed Engineer, Revenue Operations and Business Analyst; the rest are cut in cut_order. Go-to-Market
      // Engineer, Sales Operations, Solutions Engineer and RevOps Engineer are left out of this query (Apify and Indeed still ask Sales
      // Operations for the UK; a plain "Solutions Engineer" search also brings sales solutions engineers); no
      // title the UK check holds by its title (hard_hold: Marketing Automation, Market Intelligence, AE, SDR/BDR, sales or marketing
      // executive, coordinator); test/check_uk_job_code.mjs checks it
      { market: 'UK', location: 'London OR "United Kingdom" OR UK', keywords: ['GTM Engineer', 'AI Automation Engineer', 'Forward Deployed Engineer', 'Revenue Operations', 'Business Analyst', 'Data Analyst', 'AI Automation', 'Automation Specialist', 'GTM Analyst'],
        boards: ['ATS'] },
      { market: 'UK', location: 'London OR "United Kingdom" OR UK', keywords: ['GTM Engineer', 'Revenue Operations', 'Business Analyst', 'Data Analyst', 'Strategy Associate', 'Strategy & Operations'],
        boards: [['welcometothejungle.com', 'app.otta.com']] },
      // entry-level product roles in the UK, the UAE and remote
      { market: 'UK', location: 'London OR UK OR Dubai OR UAE OR remote', keywords: ['Associate Product Manager', 'Product Analyst', 'APM'],
        boards: ['ATS'] }
    ]
  },

  // --- More job sources (Batch C, score-v21). Each run, before discovery: your job-alert emails (Outlook), Apify's LinkedIn and
  //     Indeed scrapers (Free plan, with a hard monthly stop), JSearch (two requests a day at most) and LinkedIn's public job
  //     search, read logged out. Every role found goes through the same rules as discovery: tracks, markets, freshness, the
  //     UK sponsor check and the company caps. Counters and the emails already used live in sources_state.json (files_dir).
  sources: {
    enabled: true,
    alert_full_chars: 600,        // an alert email card with at least this much text gives the role its posting text
    max_postings: 250,            // roles passed on to Intake per run after every filter, newest first (120 since 5 Dec 2026; 250 since 14 Dec, the user)
    waiting_max: 400,             // 300 -> 400 so a full max_postings day fits; C3: roles kept in the waiting list (not scored today, or past max_postings); each comes back while within freshness_days
    // Role-first: each role is checked on its own (track, title rules, SDR/BDR, senior, market, freshness, US
    // residence, the UK sponsor check, the company's active role), ranked like Pipeline rows, and the best max_scored are scored
    // from their own text (no board or Google job search). New companies are added as Researched, outside the discovery cap.
    // The rest wait in Holds ("Not scored today") and come back on later runs while within freshness_days.
    // Contacts: the LinkedIn job poster first (free); a Tier A role with no poster gets one Google (Serper) contact search, at
    // most contact_serper_cap a run; Tier B roles get no contact search (and no Hunter lookup).
    // reserve: the next roles with their text, scored in place of a chosen role that drops out before scoring
    // recruiter_fallback: the contact search also asks for recruiters; one is the contact only when no one in the team qualifies
    // max_scored 18 -> 26, reserve 5 -> 6 (about 4,000 tokens and 100 s a scored role; inside stop_scoring_at)
    role_first: { enabled: true, max_scored: 26, contact_serper_cap: 10, reserve: 6, recruiter_fallback: true },
    alerts: {
      enabled: true,
      folder_id: '',              // your Outlook "Job Alerts" folder (private/configure_workflow.mjs fills it); the search covers every folder too
      days: 3,                    // emails read back this many days; each email is used once (its ID is kept for 14 days)
      catchup_days: 7,            // a sender skipped by the Market Focus is read back this many days on its first run after (each email still used once)
      max_emails: 60,             // emails read per run, newest first
      // each site's alert sender and the shape of its job links. from_domain: any sender at that domain counts
      // (Bayt sends from several addresses); it is searched with Outlook's search instead of an exact sender.
      // markets: the markets a sender's alerts cover (empty = all). With a Market Focus set, a sender runs only when the focus is one of them.
      senders: [
        { name: 'LinkedIn', markets: [], from: 'jobalerts-noreply@linkedin.com', link: 'linkedin\\.com/(?:comm/)?jobs/view/(?:[^/?#]*-)?\\d{6,}' },
        { name: 'Indeed', markets: [], from: 'donotreply@jobalert.indeed.com', link: 'indeed\\.com/(?:(?:rc/clk|viewjob|pagead/clk)[^"\\s]*[?&]jk=[a-f0-9]{8,}|pagead/clk[^"\\s]*[?&]ad=[A-Za-z0-9_-]{10,})' },   // sponsored jobs (ad ID, no job ID) too
        { name: 'GulfTalent', markets: ['UAE', 'Saudi Arabia', 'Qatar', 'Oman'], from: 'jobs@gulftalent.com', link: 'gulftalent\\.com/[a-z-]+/jobs/[a-z0-9-]+-\\d{4,}' },
        { name: 'Naukrigulf', markets: ['UAE', 'Saudi Arabia', 'Qatar', 'Oman'], from: 'myalerts@naukrigulf.com', link: 'naukrigulf\\.com/[^"\\s]*-jid-\\d+' },
        { name: 'Bayt', markets: ['UAE', 'Saudi Arabia', 'Qatar', 'Oman'], from: '', from_domain: 'bayt.com', link: 'bayt\\.com/[a-z-]+/(?:[a-z-]+/)?jobs?/[a-z0-9-]+-\\d{5,}' },
        // Glassdoor alerts (set up 12 Dec, sent to the mailbox's UK alias); only "job alert" emails count (not
        // profile or account mail); each card is company, rating, title, place, pay; a "(Glassdoor Est.)" pay is Glassdoor's guess, not used
        { name: 'Glassdoor', markets: ['UK'], from: 'noreply@glassdoor.com', subject: 'job alert', company_first: true, link: 'glassdoor\\.[a-z.]+/(?:partner/jobListing\\.htm|job-listing/)[^"\\s]*[?&](?:jobListingId|jl)=\\d{6,}' }
      ],
      max_pages: 30,              // job pages read per run on Bayt, Naukrigulf, GulfTalent and Indeed (a block stops that site for the run)
    },
    // LinkedIn read logged out: public pages only, an honest User-Agent, irregular pauses, never a sign-in or a cookie. The first
    // sign-in wall, CAPTCHA or error stops LinkedIn for the day, with no retry.
    linkedin: {
      search: true,               // the daily public job search (past 24 hours, top titles per market)
      search_pages: 12,           // search page loads a day
      min_gap_min: 15,            // no LinkedIn page within this many minutes of this Mac's last LinkedIn request (a Run Now soon after the morning run skips LinkedIn)
      skip_search_apify: 100,     // no LinkedIn search on a run where Apify's LinkedIn search already returned this many roles (0 = off)
      block_days: 2,              // no LinkedIn search on a day after LinkedIn blocked its first request this many days running (0 = off)
      job_pages: 20,              // job pages read a day (roles no source has a description for), best-ranked roles first
      pause_s: [4, 11],           // a random pause between two LinkedIn pages
      // the UK core lane (automation and GTM engineering) first, London then the whole UK, then the
      // other UK titles; the UK list is its own (Sales Operations, Marketing Automation and the other medium-skilled titles left out)
      searches: [
        { market: 'UK', location: 'London, England, United Kingdom', titles: ['GTM Engineer', 'Go-to-Market Engineer', 'Growth Engineer', 'RevOps Engineer', 'GTM Systems', 'AI Automation Engineer', 'Automation Engineer', 'AI Engineer'] },
        { market: 'UK', location: 'London, England, United Kingdom', titles: ['AI Solutions Engineer', 'Solutions Engineer', 'Forward Deployed Engineer', 'AI Agent', 'Workflow Automation', 'AI Implementation', 'n8n'] },
        { market: 'UK', location: 'United Kingdom', titles: ['GTM Engineer', 'Go-to-Market Engineer', 'Growth Engineer', 'RevOps Engineer', 'GTM Systems', 'AI Automation Engineer', 'Automation Engineer', 'AI Engineer', 'AI Solutions Engineer', 'Solutions Engineer', 'Forward Deployed Engineer', 'AI Agent', 'Workflow Automation', 'AI Implementation', 'n8n'] },
        { market: 'UK', location: 'United Kingdom', titles: ['Business Analyst', 'Technical Business Analyst', 'IT Business Analyst', 'Commercial Analyst', 'Pricing Analyst', 'Marketing Analyst', 'Risk Analyst', 'Credit Risk Analyst', 'Credit Analyst', 'Commercial Finance Analyst', 'Strategy Analyst', 'Strategy Associate'] },
        { market: 'UK', location: 'United Kingdom', titles: ['Associate Consultant', 'Consulting Analyst', 'Management Consultant', 'Strategy Consultant', 'Business Consultant', 'Transformation Analyst', 'Associate Product Manager', 'Solutions Consultant', 'Revenue Operations', 'Data Analyst', 'Account Manager', 'Key Account Manager', 'Business Development Manager'] },
        { market: 'UAE', location: 'United Arab Emirates', titles: ['GTM Engineer', 'Revenue Operations', 'Sales Operations', 'Business Analyst', 'Strategy Analyst', 'Account Manager'] },
        { market: 'Saudi Arabia', location: 'Saudi Arabia', titles: ['GTM Engineer', 'Revenue Operations', 'Sales Operations', 'Business Analyst', 'Strategy Analyst', 'Account Manager'] },
        { market: 'Ireland', location: 'Ireland', titles: ['GTM Engineer', 'Revenue Operations', 'Business Analyst', 'Data Analyst'] },
        { market: 'Qatar', location: 'Qatar', titles: ['Revenue Operations', 'Sales Operations', 'Business Analyst', 'Data Analyst'] },
        { market: 'Oman', location: 'Oman', titles: ['Sales Operations', 'Business Analyst', 'Data Analyst'] },
        { market: 'Netherlands', location: 'Netherlands', titles: ['GTM Engineer', 'Revenue Operations', 'Business Analyst'] },
        { market: 'Pakistan', location: 'Pakistan', titles: ['GTM Engineer', 'Revenue Operations', 'Business Analyst', 'Data Analyst'] }
      ]
    },
    // Apify (Free plan: $10 a month, no card, pauses at the limit and never charges; the month runs from the 15th). The month's usage is read from Apify before each run.
    apify: {
      enabled: true,
      stop_usd: 9.00,             // every Apify run stops when the month's usage reaches this
      // spend a month per job, spread evenly over the month (a day may use what earlier days left)
      // linkedin_details $1.50 (16 Nov 2026): about 10 chosen roles a day at $0.004; stop_usd still caps the month's total
      // company_search $0.80 taken from linkedin_details' unused share (it used
      // $0.09 in the cycle's first 5 days, about $0.55 a month); linkedin_search and indeed unchanged
      // linkedin_details 2.00, company_search 1.50, indeed 2.50; linkedin_search unchanged
      // the career-site trial's $0.75 a cycle comes out of the Indeed line (2.50 -> 1.75)
      budgets: { linkedin_search: 2.50, linkedin_details: 2.00, company_search: 1.50, indeed: 1.75, career_sites: 0.75 },
      // one-week trial of alfalfa's Career Site Jobs Scraper (company career sites on Greenhouse, Lever,
      // Workday and the like). UK only, whatever the Market Focus; started without waiting on Mon/Wed/Fri morning runs (a full search
      // takes about 25 minutes) and read on the next run; about $0.25 a run from the free credit, never past max_charge_usd a run, the
      // career_sites budget or stop_usd. Found By "Career sites (trial)". Each read is logged to career_sites_trial.json in files_dir.
      career_sites: { enabled: true, actor: 'alfalfa~career-site-jobs-scraper', days: [1, 3, 5], start_until: '2026-12-18', trial_until: '2026-12-19',
        markets: ['UK'], locations: ['United Kingdom'], posted_within_days: 3, max_jobs: 80, max_charge_usd: 0.30, est_usd_per_run: 0.25, pending_max_days: 3,
        exclude_keywords: ['senior', 'sr', 'lead', 'head', 'director', 'vp', 'principal', 'staff', 'intern', 'graduate'] },
      // LinkedIn company search (8b, trial): one alfalfa run a day over your "Google only" targets (Careers Platform), the company
      // names as keywords per market, past 24 hours, titles on your tracks; only roles whose company is one of those targets are kept.
      // Its spend is counted from the jobs it returns (est_usd_per_job), so it never comes out of linkedin_search's share.
      // also targets whose last careers check failed; dream and Tier A targets first, at most max_names
      company_search: { enabled: true, max_jobs: 120, hours: 24, names_per_url: 10, max_names: 100 },   // 120 jobs, 100 names
      // LinkedIn search (alfalfa; curious_coder when alfalfa fails twice in a row): your 20 alerts, past 24 hours, titles on your tracks
      linkedin: { actor: 'alfalfa~linkedin-jobs-scraper', actor_id: 'e98XAu5rphu6by5Kh', max_jobs: 250, hours: 24, est_usd_per_job: 0.0003,
        fallback: 'curious_coder~linkedin-jobs-scraper', fallback_id: 'hKByXkMQaC5Qt9UMN', fallback_max: 100, fallback_usd_per_job: 0.002 },
      // LinkedIn job details: only for the roles chosen for scoring (role_first) that still have no description
      details: { actor: 'blueskyscraper~linkedin-job-details-scraper', actor_id: 'qpRFnUn4i1fZdbWpe', max_per_run: 25, est_usd_per_job: 0.004 },   // 25 a run since 5 Dec 2026
      // Indeed (blackfalcondata): 3 days back, only postings it has not returned before (incremental), one country a run in turn
      // a run really costs about $0.033 (16 Nov: $0.030-0.036), so $1.00 a month pays for about one a day;
      // UK, UAE and Saudi Arabia in turn, each covered every day by the 3-day window
      // incremental mode off. With the UK run on every run under UK focus, the actor's incremental state left only the
      // postings added since the last run (4 Dec: 1 role, 5 Dec: 3, against 60 before). Repeats are dropped by the agent's own checks.
      indeed: { actor: 'blackfalcondata~indeed-scraper', actor_id: 'CKxgUm9mncVkLYoP7', countries_per_run: 2, days: 3, max_results: 60, est_usd_per_run: 0.033, incremental: false, max_queries: 12,   // at most 12 searches a run (25 in one run gave 0 roles); a longer list goes round by day
          // 2 countries a run (the focus country alone under a Market Focus)
        countries: { UK: 'UK', UAE: 'AE', 'Saudi Arabia': 'SA' },
        queries: ['revenue operations', 'sales operations', 'crm analyst', 'business analyst', 'data analyst', 'strategy analyst', 'account manager', 'account executive',
          'marketing automation', 'ai automation', 'automation specialist', 'gtm analyst', 'market intelligence'],   // score-v46 (3 Dec 22:33, 22:51); max_results and the cost per run are unchanged
        // the SALES queries go only on these countries' turns (SALES is Gulf only since 3 Dec); the UK turn leaves them out
        sales_queries: ['account manager', 'account executive'], sales_query_markets: ['UAE', 'Saudi Arabia'],
        // the UK's own list, the core lane first (the UK turn uses only these)
        uk_queries: ['gtm engineer', 'ai automation engineer', 'automation engineer', 'solutions engineer', 'ai engineer', 'revops engineer', 'workflow automation', 'n8n',
          'business analyst', 'technical business analyst', 'commercial analyst', 'pricing analyst', 'marketing analyst', 'credit risk analyst', 'commercial finance analyst',
          'strategy analyst', 'associate consultant', 'management consultant', 'transformation analyst', 'associate product manager', 'revenue operations', 'data analyst',
          'account manager', 'key account manager', 'business development manager'],
        // misceres, for the UK and the UAE only, when blackfalcondata returns nothing there two runs in a row (Dashboard says so)
        fallback: 'misceres~indeed-scraper', fallback_id: 'hMvNSpz3JnHgl5jkh', fallback_countries: { UK: 'GB', UAE: 'AE' }, fallback_max_day: 10, fallback_usd_per_job: 0.006 },
      // your 20 LinkedIn job alerts. f_E: 2 = Entry level, 4 = Mid-Senior level
      searches: [
        { name: 'UKCoreLDN', markets: ['UK'], location: 'London, England, United Kingdom', f_E: [2, 4], titles: ['GTM Engineer', 'Go-to-Market Engineer', 'Growth Engineer', 'RevOps Engineer', 'GTM Systems', 'AI Automation Engineer', 'Automation Engineer', 'AI Engineer', 'AI Solutions Engineer', 'Solutions Engineer', 'Forward Deployed Engineer', 'AI Agent', 'Workflow Automation', 'AI Implementation', 'n8n'] },   // the UK core lane, London first
        { name: 'UKCore', markets: ['UK'], f_E: [2, 4], titles: ['GTM Engineer', 'Go-to-Market Engineer', 'Growth Engineer', 'RevOps Engineer', 'GTM Systems', 'AI Automation Engineer', 'Automation Engineer', 'AI Engineer', 'AI Solutions Engineer', 'Solutions Engineer', 'Forward Deployed Engineer', 'AI Agent', 'Workflow Automation', 'AI Implementation', 'n8n'] },
        { name: 'UKPro', markets: ['UK'], f_E: [2, 4], titles: ['Business Analyst', 'Technical Business Analyst', 'IT Business Analyst', 'Commercial Analyst', 'Pricing Analyst', 'Marketing Analyst', 'Risk Analyst', 'Credit Risk Analyst', 'Credit Analyst', 'Commercial Finance Analyst', 'Strategy Analyst', 'Strategy Associate'] },
        { name: 'UKPro2', markets: ['UK'], f_E: [2, 4], titles: ['Associate Consultant', 'Consulting Analyst', 'Management Consultant', 'Strategy Consultant', 'Business Consultant', 'Transformation Analyst', 'Associate Product Manager', 'Solutions Consultant', 'Revenue Operations', 'Data Analyst', 'Account Manager', 'Key Account Manager', 'Business Development Manager'] },
        { name: 'G13', markets: ['UAE', 'Saudi Arabia'], f_E: [2, 4], titles: ['GTM Engineer', 'Revenue Operations', 'RevOps', 'Sales Operations', 'CRM Analyst', 'Revenue Analyst',
          'Marketing Operations', 'AI Automation', 'AI Operations', 'Workflow Automation', 'GTM Systems', 'Revenue Systems', 'Marketing Automation', 'Automation Specialist', 'GTM Analyst', 'Market Intelligence'] },   // Deal Desk dropped (22:51)
        { name: 'G9', markets: ['European Union', 'Qatar', 'Netherlands', 'Oman', 'Pakistan', 'Ireland'], f_E: [2, 4], titles: ['GTM Engineer', 'Revenue Operations', 'RevOps', 'Sales Operations',
          'CRM Analyst', 'Revenue Analyst', 'Marketing Operations', 'AI Automation'] },   // Deal Desk dropped
        { name: 'B15', markets: ['UAE', 'Saudi Arabia'], f_E: [2], titles: ['Business Analyst', 'Data Analyst', 'Commercial Analyst', 'Pricing Analyst', 'Strategy Analyst', 'Strategy Associate',
          'Business Operations', 'Associate Consultant', 'Product Analyst', 'Associate Product Manager', 'Consulting Analyst', 'Advisory Analyst', 'Transformation Analyst',
          'Market Intelligence'] },   // Business Systems Analyst and Financial Analyst dropped, Market Intelligence added (22:51)
        { name: 'B10', markets: ['Ireland', 'Qatar', 'Oman', 'Netherlands', 'Pakistan'], f_E: [2], titles: ['Business Analyst', 'Data Analyst', 'Commercial Analyst', 'Pricing Analyst',
          'Strategy Analyst', 'Strategy Associate', 'Business Operations', 'Associate Consultant', 'Product Analyst', 'Associate Product Manager'] },
        { name: 'Sales4', markets: ['UAE', 'Saudi Arabia'], f_E: [2, 4], titles: ['Account Manager', 'Account Executive', 'Key Account Manager', 'Business Development Manager'] },
        { name: 'Sales2', markets: ['UK'], f_E: [2, 4], titles: ['Account Executive', 'Account Manager'], retired: '2026-12-04: SALES is Gulf only; the user deletes this alert' }   // retired: never run; its alert emails are dropped by the Gulf-only hold
      ],
      // LinkedIn's names for your markets in a search link
      locations: { UAE: 'United Arab Emirates', 'Saudi Arabia': 'Saudi Arabia', UK: 'United Kingdom', Ireland: 'Ireland', Qatar: 'Qatar', Oman: 'Oman', Netherlands: 'Netherlands',
        Pakistan: 'Pakistan', 'European Union': 'European Union' }
    },
    // JSearch (RapidAPI Basic plan: 200 requests a month, a hard limit; it resets on reset_day). Its dates are never trusted:
    // each role's own page is read for its posting date.
    jsearch: {
      enabled: true,
      per_day: 6,                 // six a day (five UK searches and one Gulf search; 6 x 30 stays under month_cap)
      month_cap: 190,             // no request once this many were made this month (a margin under 200)
      reset_day: 15,
      searches: [                 // one request each a day; each takes the next title of its list in turn
        // the UK core lane first (London, then the UK), then the other UK titles
        { market: 'UK', country: 'gb', titles: ['gtm engineer in London', 'ai automation engineer in London', 'automation engineer in London', 'solutions engineer in London', 'ai engineer in London', 'revops engineer in London', 'forward deployed engineer in London', 'workflow automation in London', 'ai implementation in London', 'n8n in London', 'growth engineer in London', 'ai solutions engineer in London', 'go-to-market engineer in London', 'gtm systems in London', 'ai agent in London'] },
        { market: 'UK', country: 'gb', titles: ['gtm engineer', 'ai automation engineer', 'automation engineer', 'solutions engineer', 'ai engineer', 'revops engineer', 'forward deployed engineer', 'workflow automation', 'ai implementation', 'n8n', 'growth engineer', 'ai solutions engineer', 'go-to-market engineer', 'gtm systems', 'ai agent'] },
        { market: 'Gulf', country: ['ae', 'sa', 'qa'], titles: ['revenue operations', 'business analyst', 'sales operations', 'data analyst', 'strategy analyst', 'account manager'] },
        { market: 'UK', country: 'gb', titles: ['business analyst', 'technical business analyst', 'it business analyst', 'commercial analyst', 'pricing analyst', 'marketing analyst', 'risk analyst', 'credit risk analyst', 'credit analyst', 'commercial finance analyst'] },
        { market: 'UK', country: 'gb', titles: ['strategy analyst', 'strategy associate', 'associate consultant', 'consulting analyst', 'management consultant', 'strategy consultant', 'business consultant', 'transformation analyst', 'associate product manager', 'solutions consultant', 'revenue operations'] },
        { market: 'UK', country: 'gb', titles: ['data analyst', 'account manager', 'key account manager', 'business development manager'] }
      ]
    },
    // "source broken: <name>" (Holds and the Dashboard) when a source that normally finds roles returns none this many runs in a row
    health: { zero_runs: 2, busy_min: 3, weekly: ['Naukrigulf alerts'], weekly_days: 8,
      history_runs: 14, zero_streak: 3, zero_avg_min: 5, low_share: 0.25, min_history: 5 }   // each source against its last 14 runs (0 three runs in a row after averaging 5+, or under 25% of its median)   // weekly sources: broken only after weekly_days with no roles (19 Nov 2026)
  },

  // --- Outreach templates (your playbook): the model follows the one for the contact's type and replaces the
  //     bracketed parts using only the profile and the posting. Rules: one specific line about them, one proof
  //     point, one small ask. The ask comes from the A/B test below.
  outreach_templates: {
    hiring_manager: "Hi [Name], I've applied for the [Role] on your team. I spent 3 years on B2B sales analysis at Example Data Co, where my forecasts supported 25% revenue growth, and I built an n8n research agent. [Ask]",
    recruiter: "Hi [Name], I'm looking at [Track] roles in [Market]. Background: 3 years B2B sales and pipeline analytics, MSc Business Analytics, SQL, Power BI, HubSpot, n8n. Available to start immediately. [Ask]"
  },
  // --- Outreach templates by contact kind (5 Dec 2026, the user approved 4 Dec; private/Applications/outreach_templates.md). The
  //     model fills [Hook] (one concrete detail from the posting), [Proof] (PROOF POINT, chosen by the role's top requirement:
  //     proof_needs words -> proof_by_need, never one already sent to someone else at the company) and [Question] (one of the
  //     kind's questions, by Ask Variant, never one already used at the company). No referral ask in a first message; one number
  //     at most; sign_off ("Best") + sender_first_name on its own line in a first message only.
  outreach: {
    sign_off: 'Best',
    kinds: {
      hiring_manager: "Hi [Name], [Hook] caught my eye, so I've applied for the [Role] role. [Proof] [Question]",
      team: "Hi [Name], I've applied for the [Role] role at [Company] and saw you're a [Their title] there. [Proof] [Question] Any pointer would help.",
      recruiter: "Hi [Name], I've applied for the [Role] role at [Company]. [Proof] [Question] Happy to send my CV here.",
      founder: "Hi [Name], [Hook] caught my eye, so I've applied for the [Role] role at [Company]. [Proof] [Question]"
    },
    questions: {
      hiring_manager: ['What matters most to you in this hire?', 'What would a strong first three months look like in this role?', "Is there anything in my background you'd want to see more of?"],
      team: ['What does the team value most in the role?', 'What is the team working on at the moment?', 'What do you wish you had known before joining?'],
      recruiter: ["Is there anything else you'd like from me at this stage?"],
      founder: ['Would you be open to a quick 2-3 minute chat?']
    },
    // the need each requirement sentence names, first match wins (keys of proof_by_need)
    proof_needs: {
      automation: ['automation', 'n8n', 'zapier', 'workflow', 'ai agent', 'agents', 'llm', 'gtm engineer', 'marketing operations', 'integrations'],
      gtm: ['revenue operations', 'revops', 'sales operations', 'sales cycle', 'pipeline management', 'quota', 'crm', 'salesforce', 'hubspot', 'go-to-market', 'gtm'],
      data: ['sql', 'excel', 'power bi', 'tableau', 'forecast', 'forecasting', 'reporting', 'dashboards', 'analytics', 'data analysis', 'kpi'],
      commercial: ['business case', 'stakeholder', 'client-facing', 'clients', 'commercial', 'strategy', 'consulting', 'pricing', 'roi'],
      degree: ['degree', 'masters', 'msc', 'bachelor', 'graduate']
    }
  },
  // the proof sentence for each need (private: filled from your profile; plain words, no more than one number)
  proof_by_need: {
    automation: 'I built an n8n research agent that finds contacts and drafts outreach.',
    gtm: 'At Example Data Co I ran the full sales cycle.',
    data: 'At Example Data Co I built forecasts and pipeline reports in Excel.',
    commercial: 'At Example Data Co I wrote client business cases.',
    degree: 'I hold an MSc in Business Analytics.'
  },
  // --- Template fallback: when the model's note stays over the limit, code writes it as
  //     "Hi [Name], I applied for the [Role] role at [Company]." + the model's personal line (dropped if it does not fit) +
  //     the proof point for the role's track + the ask. Write each proof point in your profile's own words and
  //     keep its numbers exactly as in the profile, in digits or words ("three" counts as 3); a number
  //     not in the profile stops the configure step and the tests. Each track has its own (take them from its master CV).
  fallback_proof: {
    BA: 'At Example Data Co my forecasts supported 1,000+ leads.',
    GTM: 'At Example Data Co I contributed to 25% revenue growth in B2B sales.',
    STRAT: 'I built an open-source n8n research and outreach agent.',
    SALES: 'At Example Exports I brought in $100k revenue across 200+ clients.',
    PRODUCT: 'I built an open-source n8n research and outreach agent from a manual research process.'
  },
  // --- Workbook views (6 Dec 2026). After its other writes each run writes, as values: the As Of date in ControlTbl (the date the
  //     Dashboard and Pipeline formulas count from, in place of TODAY()), the Dashboard cells that repeat the last Runs row, the
  //     LinkedIn Queue (one row per draft, rows first_row to first_row + rows - 1; clear_cells are the old hidden helper spills)
  //     and a plain fill on the Outreach rows whose role is to apply to today or was applied today (cleared the next run).
  workbook_views: {
    enabled: true,
    as_of: { enabled: true, header: 'As Of', format: 'd mmm yyyy' },
    dashboard_runs: { enabled: true, sheet: 'Dashboard', blocks: [   // each cell: a Runs column, or [column, text with {v}]
      { range: 'H6:H11', cells: ['date', 'mode', 'pipeline_rows', 'outreach_rows', 'holds', 'hunter_credits_left'] },
      { range: 'H36:H47', cells: ['src_li_alert', 'src_indeed_alert', 'src_gulftalent_alert', 'src_naukrigulf_alert', 'src_bayt_alert', 'src_apify_li',
        'src_apify_indeed', 'src_jsearch', 'src_li_search', 'src_new_roles', 'apify_usd_month', 'jsearch_month'] },
      { range: 'G48:G49', cells: [['sources_broken', 'Source broken: {v} (no roles two runs in a row; check it)'], ['indeed_fallback', 'Indeed fallback in use: {v}']] },
      { range: 'G46', cells: [{ cfg: 'sources.apify.stop_usd', money: true, text: 'Apify spend this month ($, stops at {v})' }] }   // the label reads the stop from Config
    ] },
    linkedin_queue: { enabled: true, sheet: 'LinkedIn Queue', first_row: 4, rows: 100, alumni_days: 14, clear_cells: ['T4', 'AC4', 'AI4', 'AS4'] },
    outreach_fill: { enabled: true, color: '#E2EFDA' },
    // data rows stay one line high and long text stays in its cell (shown whole in the formula bar):
    // each run sets row_height on every row of these tables and the LinkedIn Queue rows, and turns wrap text off on the table and
    // again on its long text columns. Formatting only; no value changes.
    row_format: { enabled: true, row_height: 15,
      tables: { OutreachTbl: ['LinkedIn Note (draft)', 'Email / InMail (draft)', 'Follow-up (draft)', 'Notes'], PipelineTbl: ['Notes', 'Fit Reason', 'Missing Info', 'Next Action'],
        TargetsTbl: ['Notes'], HoldsTbl: ['Reason'] },
      queue_range: 'A4:AS103' }
  },
  // --- Holds archive. Once a week, on live runs, at the end of the run: Holds rows older than keep_days are saved to
  //     holds_archive_<date>_<run>.csv in sponsor_check.files_dir, then removed from the Holds table (nothing is removed if the
  //     file could not be saved). Kept whatever their age: the keep_stages rows (the agent reads them) and alumni rows up to
  //     alumni_days. weekly_day: 0 = Sunday ... 6 = Saturday (1 = Monday). One Holds row "(holds archive)" says what moved.
  holds_archive: { enabled: true, weekly_day: 1, keep_days: 30, alumni_days: 30, keep_stages: ['auto-fill', 'runs'], max_rows: 1000 },
  // --- Follow-up drafts (C1). A sent Outreach row that is not finished gets a follow-up draft in Follow-up (draft), after_days
  //     after Date Sent, once. Finished: Replied? Yes, any Outcome, Notes saying "Not sending", or its Pipeline row closed.
  //     Code fills [Name], [Role], [Proof] (the role's track proof point) and [Ask]; nothing is ever sent.
  follow_up: {
    enabled: true,
    after_days: 7,
    // no sign-off in a follow-up; [Proof] is a proof point not used in the first note
    template: "Hi [Name], thanks for connecting. I'm still keen on the [Role] role at [Company]. [Proof] [Ask]",
    template_no_role: "Hi [Name], thanks for connecting. [Proof] [Ask]",   // a row with no Linked Pipeline ID
    ask: 'Would a quick 2-3 minute chat this week suit you?'
  },
  // --- Follow-ups due and the Log outreach link: GET localhost:5681/followups-due and /log-outreach.
  //     open_statuses: Pipeline statuses whose follow-ups are listed; next_days: Next Follow-up after a follow-up is logged;
  //     find_team: the team words of each track's LinkedIn search, one link each (3 Dec 2026 night: inside the company's People tab,
  //     linkedin.com/company/<slug>/people/?keywords=<team words> <city>, slug from company_li.json or a company link in the row);
  //     note_max: the first-contact note's length limit; company_li_keep_days: how long company_li.json keeps a slug or location.
  // one follow-up per row, due after_days after the later of Date Sent and the acceptance (alumni: alumni_after_days
  // working days after it), never on a weekend; invitations not accepted are listed as pending, withdraw_days and over = withdraw
  followups: { open_statuses: ['Applied', 'Outreach Sent'], next_days: 7, note_max: 300, company_li_keep_days: 180, alumni_after_days: 3, withdraw_days: 21,
    first_ask: 'What does the team value most in the role?', follow_ask: 'Would a quick 2-3 minute chat this week suit you?',   // templates 2 and 7
    find_team: { GTM: ['revenue operations', 'sales operations'], BA: ['analytics'], STRAT: ['strategy', 'consulting'], PRODUCT: ['product'], SALES: ['sales'] } },
  // --- Alumni contacts (C3). For a company with a Tier A role this run, one Google search (Serper) for people from your
  //     university at that company: at most max_per_run searches a run, and once per company every every_days. A person
  //     counts only when the result names one of the role's schools AND the company, and shows them in the role's market
  //     (Remote and Other are not checked). The note is written from template (Type = Alumni); nothing is ever sent. A search
  //     that finds no one goes to Holds (stage "alumni") with a link to the school's LinkedIn alumni page, and the LinkedIn
  //     Queue lists it under "Find alumni" so you can look yourself. Uses no Hunter credits.
  alumni: {
    enabled: true,
    // One entry per school. name: used in the note. match: the names a search result may use. not: other universities
    // with a similar name, which never count. markets: the role markets the school is searched for ([] = every market).
    // alumni_page: the school's LinkedIn alumni page ('' if you don't have it). All of a market's schools share one search.
    schools: [
      { name: 'Example University', match: ['Example University', 'University of Example'], not: ['Example Metropolitan University'], markets: [],
        alumni_page: 'https://www.linkedin.com/school/example-university/people/' },
      { name: 'Example Business School', match: ['Example Business School', 'EBS'], not: [], markets: ['UAE', 'Saudi Arabia', 'Qatar', 'Oman', 'Pakistan'], alumni_page: '' }
    ],
    max_per_run: 2,
    every_days: 30,
    // no referral ask in the first message; the ask is the second message (referral_template, no sign-off)
    template: "Hi [Name], fellow [School] grad here. I've applied for the [Role] role at [Company] and saw you work there. How have you found the team? I'd value a quick pointer.",
    template_short: "Hi [Name], fellow [School] grad here. I've applied for the [Role] role at [Company]. How have you found the team?",
    referral_template: "Thanks for connecting, [Name]. If you think I could be a fit for the [Role] role, would you be open to referring me? I can send my CV and the job link to make it easy."
  },
  // --- A/B test of the ask, per template (the variant is fixed per company for the whole round).
  //     1 = the playbook's ask; 2 = the alternative being tested (written to Outreach as Ask Variant 1 or 2).
  //     Change test_round when you change an ask.
  ab_test: {
    test_round: '2026-11-r1',
    asks: {
      hiring_manager: { 1: 'Would you be open to a 10-minute call this week?', 2: 'Could I send you my CV directly?' },
      recruiter: { 1: "Happy to send a CV if you're working on anything similar.", 2: 'Are you working on any roles like this that I could be considered for?' }
    }
  },
  // LinkedIn allows 300 characters in a note; the model is asked for 270 so it lands under 300 the first time.
  // Still over: up to shorten_requests requests to shorten it; still over after those: built from the template.
  limits: { linkedin_note_max_chars: 300, linkedin_note_target_chars: 270, shorten_requests: 2, email_max_words: 120 },
  // Auto-fill: one Google search per company with an empty Website Domain or Careers Page (researched this run,
  // once per company). Confirmed values are written with "filled by agent: check" in Notes; the rest go to Holds.
  autofill: { enabled: true, max_per_run: 5 },
  // InMail: for these tiers, when there is no verified email, a short InMail is drafted into Email / InMail (draft) too
  inmail: { tiers: ['A'], subject_max_chars: 200, body_words: 120, body_max_chars: 1900, body_target_chars: 1700 },
  // Money in drafts: the role's market currency, by fixed figures only. `currency` names each
  // market's currency; `currency_figures` gives, for each US-dollar figure in your profile, its fixed figure in each currency
  // (filled from your private profile by private/configure_workflow.mjs; the one below is an example). Any other figure,
  // and Remote, Other or unlisted markets, stay in US dollars. Nothing is converted at a rate.
  currency: { 'UAE': 'AED', 'Qatar': 'QAR', 'Saudi Arabia': 'SAR', 'Oman': 'OMR', 'UK': 'GBP', 'Ireland': 'EUR', 'Netherlands': 'EUR', 'Pakistan': 'PKR' },
  currency_figures: {
    '$100k': { AED: 'AED 367k', QAR: 'QAR 364k', SAR: 'SAR 375k', OMR: 'OMR 38k', GBP: '£76k', EUR: '€91k', PKR: 'PKR 28M' }
  },

  // --- Your profile. Scoring and drafts may use ONLY these facts.
  //     The shipped text is a fictional example: replace it with your own.
  profile: [
    'MSc Business Analytics, Example University (Distinction, 2026).',
    '3 years B2B sales and account management: Example Data Co (25% revenue growth; supported 1,000+ leads with forecasts), Example Exports ($100k revenue, 200+ clients).',
    'Skills: SQL, Python, Power BI, Tableau, Excel, HubSpot, n8n, LLM APIs.',
    'Built an open-source n8n research and outreach agent.',
    'Based in Example City; open to relocating to the UAE or Saudi Arabia, or working remotely. Available to start immediately.'
  ].join('\n'),
  sender_first_name: 'Alex',
  // employer and school names a draft may use, spelt as in the profile (a near miss is put right). Filled privately.
  profile_names: ['Example Corp', 'Example University'],
  // drafts mention relocation only for roles in these markets (the profile line that says so is left out
  // of every other draft); a draft names the market like this ("roles in the Netherlands")
  relocation_markets: ['UAE', 'Saudi Arabia'],
  // drafts for these markets never name the home city or offer remote work from it
  drafts_no_home_markets: ['UK', 'Ireland', 'Netherlands'],
  drafts_home_words: [],
  market_phrases: { Oman: 'Oman', UAE: 'the UAE', UK: 'the UK', Netherlands: 'the Netherlands', Remote: 'remote roles', Other: 'remote roles' },

  // --- Careers sites: company job systems read directly, free, with no login, key or bot-check workaround.
  // Target Companies' Careers Platform and Careers Board columns name the system (Careers Platform "Google only" = searched
  // through Google as before). A site that blocks the agent or shows a bot check is left for that run, with a Holds note.
  careers_sites: {
    enabled: true,
    page_size: 20,        // postings per request (small pages)
    max_pages: 5,         // requests per country per site, per check
    max_details: 10,      // job pages read per company in research (titles on your tracks first)
    list_pages: 15,          // a listing page of a group site (Careers Board with a path): pages read at most
    first_seen_keep_days: 90, // a careers site with no posting dates: how long the daily check remembers the day it first saw each posting
    board_check_details: 4,   // job pages read per site in the daily board check (new titles on your tracks with no date in the list)
    own_site_links: 400,  // job links taken from an own site's sitemap or careers page
    pause_ms: 800,        // between two requests to the same site
    timeout_s: 20,
    user_agent: 'Mozilla/5.0 (compatible; job-search-agent/1.0; personal job search, reads public careers pages)',
    // country names and codes the sites use for your markets
    countries: { UAE: ['United Arab Emirates', 'UAE'], 'Saudi Arabia': ['Saudi Arabia', 'KSA'], UK: ['United Kingdom', 'UK', 'Great Britain'], Ireland: ['Ireland'],
      Qatar: ['Qatar'], Oman: ['Oman'], Netherlands: ['Netherlands', 'The Netherlands'], Pakistan: ['Pakistan'] },
    iso2: { UAE: 'AE', 'Saudi Arabia': 'SA', UK: 'GB', Ireland: 'IE', Qatar: 'QA', Oman: 'OM', Netherlands: 'NL', Pakistan: 'PK' },
    iso3: { UAE: 'ARE', 'Saudi Arabia': 'SAU', UK: 'GBR', Ireland: 'IRL', Qatar: 'QAT', Oman: 'OMN', Netherlands: 'NLD', Pakistan: 'PAK' },
    proxy: ''             // tests only: every careers-site request goes to <proxy>/<host>/<path>
  },
  // careers sites that build their job list in the browser (Careers Platform "Browser", Careers Board =
  // the job list's address without https://). tools/browser_reader.mjs opens them in a headless browser before the run
  // (LaunchAgent, 07:31) and saves browser_jobs.json in sponsor_check.files_dir; the daily check reads that file. Each live
  // run saves the list of Browser sites (browser_sites.json) for the next morning. A challenge, sign-in or bot check stops a
  // site (Target Companies: Google only), never worked around.
  browser_reader: {
    enabled: true,
    max_age_hours: 20,    // browser_jobs.json older than this is not used (the sites count as not read that day)
    pause_ms: 2500,       // between two pages (plus a random part up to the same again)
    site_timeout_s: 60,   // one site's list page
    total_time_s: 600,    // the whole browser run; sites left after this are read the next day
    details: 4            // job pages opened per site (titles on your tracks, in your markets)
  },

  // --- Endpoints (change only for testing against a mock server)
  endpoints: {
    graph: 'https://graph.microsoft.com/v1.0',   // Microsoft Graph: the control table on the Dashboard
    n8n_api: 'http://localhost:5678/api/v1',   // this n8n's own API: the run guard asks it which runs are going
    sponsor_register: 'https://www.gov.uk/api/content/government/publications/register-of-licensed-sponsors-workers',   // the page's data: its CSV link and date
    nl_register: 'https://ind.nl/en/public-register-recognised-sponsors/public-register-regular-labour-and-highly-skilled-migrants',   // the IND register page (a table of names and KVK numbers)
    companies_house: 'https://api.company-information.service.gov.uk',
    greenhouse: 'https://boards-api.greenhouse.io/v1/boards',
    lever: 'https://api.lever.co/v0/postings',
    ashby: 'https://api.ashbyhq.com/posting-api/job-board',
    serper: 'https://google.serper.dev',
    hunter: 'https://api.hunter.io/v2',
    workable: 'https://apply.workable.com/api/v1/widget/accounts',
    linkedin_jobs: 'https://www.linkedin.com/jobs/view',
    smartrecruiters: 'https://api.smartrecruiters.com/v1/companies',
    pinpoint: 'https://{slug}.pinpointhq.com/postings.json',   // {slug} = the board name, e.g. kestrelpay
    apify: 'https://api.apify.com/v2',   // Apify (LinkedIn and Indeed scrapers)
    jsearch: 'https://jsearch.p.rapidapi.com',   // JSearch (RapidAPI)
    linkedin_search: 'https://www.linkedin.com/jobs/search'   // LinkedIn's public job search (logged out)
  },
  ats_guess_slugs: true,          // try public job boards with a slug guessed from the domain
  ats_guess_boards: ['greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'pinpoint'],
};

// ---------------- derived values (no need to edit) ----------------
const now = Date.now();
// Live needs the Daily Schedule path (Mode: Live) and a run not started in the editor
// ($execution.mode is 'test' for editor runs, 'production' for the active schedule).
const editorRun = String(($execution && $execution.mode) || 'test') === 'test';
const req = ($input.first() && $input.first().json) || {};
C.trigger = editorRun ? 'editor' : String(req.trigger || 'schedule');   // schedule, catchup, button, pause, backlog or editor
C.link_token = String(req.link_token || '');
C.pause_until = String(req.pause_until || '');   // kind=pause: YYYY-MM-DD, or empty (paused until you press Run)
C.power = String(req.power || '');   // the catch-up says whether the Mac was on battery when it started the run
C.market_param = C.trigger === 'button' ? String(req.market || '') : '';   // the Run link's &market=UK (Run button only; the Dashboard cell is not changed)
const scheduled = mode === 'live' && !editorRun;
C.mode = (scheduled || C.manual_runs_live) ? 'live' : 'dry_run';
C.dry_run = C.mode === 'dry_run';
C.run_id = $now.toFormat("yyyyMMdd'T'HHmm") + '-' + (C.dry_run ? 'dry' : C.trigger === 'button' ? 'link' : C.trigger === 'backlog' ? 'backlog' : 'live');   // "link": started by Run agent now
// a run started with the Run button researches up to run_now_company_cap companies; scheduled and catch-up runs keep daily_company_cap
if (C.trigger === 'button' && C.caps.run_now_company_cap) C.caps = { ...C.caps, daily_company_cap: C.caps.run_now_company_cap };
C.started_ms = now;
C.today = $now.toFormat('yyyy-MM-dd');   // in the workflow's time zone
C.started = $now.toFormat('yyyy-MM-dd HH:mm');   // the run's start time: the Runs row's date carries it
C.write_workbook_id = C.dry_run ? C.test_workbook_id : C.excel_workbook_id;   // dry runs read your workbook, write the test copy
C.write_enabled = !!C.write_workbook_id;
if ((C.calibration || {}).version && (C.calibration.learned_examples || []).length) C.prompt_versions = { ...C.prompt_versions, score: C.prompt_versions.score + '+' + C.calibration.version };
C.prompt_version = C.prompt_versions.score + '/' + C.prompt_versions.outreach;
return [{ json: C }];
