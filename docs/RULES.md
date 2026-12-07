# How the agent decides

The model scores; code decides. The model rates how well your skills and domain fit a posting. Everything else is a rule in code that you can read and test: tracks, seniority, years, markets, holds, tiers, picks and who to contact. Every role that is left out gets a Holds row with its reason.

## Postings

- **Sources**: your own job links, company job boards read through their free public APIs (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Pinpoint), careers sites (Workday, Oracle, SuccessFactors, iCIMS, Phenom, Eightfold, Teamtailor and more), job-alert e-mails, a few job APIs, and a weekly search of job boards for new companies.
- **Fresh**: first published within 7 days (`freshness_days`). An "updated" date never counts. No reliable date: "Date unknown: check yourself".
- **Real and open**: a board that no longer lists a role marks it Expired. Closing dates are read; roles closing soon go first. An open check re-reads open postings each run.
- **Clean text**: hidden text, HTML comments, zero-width characters and lines written to a model ("ignore previous instructions") are removed before any model reads a posting, and counted in Notes. Postings, e-mails and search results stay inside `<untrusted>` tags in every prompt.
- **Duplicates**: the same title and market at the same company within 14 days, or near-identical text, is one role.
- **Agencies**: a recruitment agency posting is held in the UK ("employer unknown") and capped at Tier B elsewhere. Agencies are never added as target companies.
- **Suspect postings**: paid job-assistance and home-based task postings are held for you to check. An apply link on a test host, a link shortener or a look-alike domain is flagged.

## Titles and tracks

- Each title maps to one track (by default BA, GTM, STRAT, PRODUCT, SALES), with keyword lists in Config (`tracks`). Abbreviations count ("Sr", "Mgr").
- Excluded everywhere: head, director, VP, lead-level and architect titles, graduate schemes and rotational programmes, most engineer titles, BI developer titles, SDR and BDR titles, admin titles. Your own job links are never dropped by these rules; they are kept with a note.
- Track priority (`track_priority`) and favoured sectors order roles within a tier. They never change a score.

## Level and years

- Years asked are read whatever the wording. A role asking more than `max_years_required` (3) is held. A range on a senior title ("3-5 years, Senior ...") is held too.
- A senior or manager title with no years stated reaches Tier B at most.

## Markets

- A role's market comes from its own location, then its text. Remote counts only when it can be done from your home country.
- Each market has its own checks. The UK, the Netherlands and the Gulf are built in:
  - **UK**: the employer must be a licensed Skilled Worker sponsor (A-rated) on the GOV.UK register, matched by brand, legal name and Companies House. Roles that need security clearance or state they cannot sponsor are held. Each UK role gets a pay note against the ONS median and the Skilled Worker rates.
  - **Netherlands**: the employer must be on the IND register of recognised sponsors.
  - **Gulf**: residence-only and nationals-only postings are held.
- US-only remote roles, residence-only roles and on-site roles outside your markets are held.
- **Market Focus** (the Dashboard's control box): one market for a while. Every job source lists the markets it serves, and with a focus set a source runs only when it serves that market. A skipped source shows "skipped (focus)", never 0, and reads back 7 days on its first run after the focus moves to it.

## Fit and tiers

- The model gives points for skills and domain; code adds track and seniority points and adjusts the total:
  - **Seniority**: a senior title or 5+ years asked, -15.
  - **Missing must-haves**: each one named in a requirement sentence, -10, at most -20.
  - **Market**: the market's own checks, such as a permit salary floor.
- Tier A needs 85 after adjustment and enough model points; Tier B 60. Under 60 is skipped.
- A row whose notes say "Fit set by me" keeps your fit and tier.

## The day's picks

- Candidates are Tier A, fit 85+, posted within 7 days, in a market you can work in, and not an agency or a low-pay senior role.
- Order: fit band, then freshness, then market priority, then newest. At most two applications to one company in 30 days.
- The first `target` (Dashboard, default 15) are marked "PICK (n)"; your planning review turns the final list into "APPLY TODAY (n)".
- Short of the target: more roles are scored, then fit 80-84, then postings 8-21 days old, each with a note.
- A role you skip ("Not a pick <date>") is never offered again.

## Contacts and drafts

- Who gets a note: the hiring manager or the job's poster, and one person in the role's own team (both when both pass); a recruiter only when neither passes, except in markets where recruiters come first.
- The contact must be relevant (hiring manager or poster, the role's own team, then a recruiter for that market), work at the company now, and be based in the role's market. The exceptions are the hiring manager and a recruiter covering that market. No good contact: the contact stays empty.
- Drafts follow your templates by contact kind:
  - a hook from the posting;
  - one proof point chosen by the posting's top requirement;
  - one small closing question.
- A draft is rebuilt from the template if it:
  - invents a number;
  - claims work your profile does not describe;
  - mentions visas;
  - asks for a referral in a first message.

## LinkedIn

Read logged out only: public pages, an honest User-Agent, at most 12 search pages and 20 job pages a day, random pauses, at least 15 minutes between runs that read it. The first sign-in wall, CAPTCHA, 429 or warning stops LinkedIn for the day. The agent never signs in, never uses cookies and never works around a block.

## Your data

- The agent never writes your action columns: Applied Date, Date Sent, Replied?, Outcome and every status after Shortlisted.
- The exceptions:
  - the local links you click (mark applied, mark sent, log outreach, set status);
  - inbox tracking, which records confirmations;
  - Expired, set when a posting closes.
- A value you typed is never changed.
