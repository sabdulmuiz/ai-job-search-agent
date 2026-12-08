<div align="center">

<img src="assets/readme/hero.svg" width="100%" alt="Job Search Agent. Scout looks. You apply. The job search that runs while you sleep.">

[![CI](https://github.com/sabdulmuiz/n8n-job-search-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/sabdulmuiz/n8n-job-search-agent/actions/workflows/ci.yml)
[![Built with n8n](https://img.shields.io/badge/built%20with-n8n-EA4B71)](https://n8n.io)
[![License: MIT](https://img.shields.io/badge/license-MIT-6C7CFF)](LICENSE)

</div>

Every morning it finds new roles, checks they are real and still open, scores the fit and builds the pack. You read the pack, press submit and send the note. It is for one person running their own job search from their own computer, with free tiers and their own tracker.

You choose when it runs. Set the run for the early hours and the review and packs to follow it, and the day's list, CVs, cover letters, answers and notes are ready to submit when you wake up. The run's time and the packs' scheduled tasks are both set as [SETUP.md](SETUP.md#choosing-the-times) shows.

> [!NOTE]
> An independent project. It is not affiliated with or endorsed by Anthropic, n8n, Microsoft or LinkedIn.

The core workflow is **country-agnostic**. It is set up for the UK job market: the Skilled Worker sponsor register, Skilled Worker pay rates, UK job boards and a UK pay note on every role. See [Make it yours](docs/ADAPTING.md).

It follows **job-search best practice**: a fit score for every role with structured evaluation criteria, CVs and cover letters with forward-looking framing built only from your own experience, an honest ATS ceiling, targeted outreach, and optional salary benchmarking.

<p align="center">
<a href="#quick-start">Quick start</a> ·
<a href="#the-route">Skills</a> ·
<a href="#how-does-it-work">How does it work?</a> ·
<a href="#costs">Costs</a> ·
<a href="SETUP.md">Setup guide</a>
</p>

## Does it really work?

When I started looking for jobs after completing my master's degree, finding postings that were real, still open and a fit took longer than applying to them. I built this framework to run my own job search: the same `/run-now`, `/build-packs`, `/reach-out` and `/interview-prep` route in this repo, used every morning on my own career.

<img src="assets/readme/applications.svg" width="100%" alt="Tailored applications sent, replies and roles tracked, one envelope per tailored application.">

So far it has tracked 268 roles, and I have used it to send 66 tailored applications. The agent finds and checks the roles, and the pack is ready before I apply. Now it's yours.

## Quick start

| You need | Notes |
|---|---|
| A Mac or Linux computer | It runs while you sleep, so a machine that wakes in the morning. Windows is not supported yet |
| Node.js 24 and Python 3 | For the build, the tests and the CV checks |
| n8n (self-hosted) | Free; runs the daily workflow |
| Claude Code | Runs the skills |
| A Microsoft account | Your tracker is an Excel workbook on OneDrive. Any tracker works, Google Sheets for example, by swapping the Excel nodes; a Google Sheets version is planned |
| Free API keys | Groq and Gemini (models), Serper (search); optional Hunter, Apify, JSearch, Companies House |

1. **Fork and clone.** Fork the repository on GitHub, clone your fork, and run `npm install` in it.
2. **Install n8n and start it:** `npm install -g n8n`, then `n8n start`.
3. **Open the folder in Claude Code.**
4. **Create the free accounts** in the table above. You will type each key into n8n, never into a file.
5. **Run `/setup`.**

**Try it first, no keys.** After steps 1 and 2, `npm run demo` runs the whole workflow once in n8n against a mock server, on made-up companies and postings, and prints what it would have written to your tracker. No account, key or tracker is needed.

The full guide, with every credential and the morning schedule, is in [SETUP.md](SETUP.md).

## The route

<img src="assets/readme/route.svg" width="100%" alt="The route from setup to interview: setup, run-now, review-run, build-packs, apply-assist, reach-out and interview-prep. Indigo steps are the agent's, amber steps are yours.">

Each step is a skill you can run in Claude Code as a slash command.

| Command | What it does |
|---|---|
| `/setup` | Interviews you (or reads your CV), writes your private profile, makes your tracker, lists the credentials to add and runs one dry run |
| `/run-now` | Starts one run now and hands over to the review. The same run starts by itself every morning |
| `/review-run` | Read-only review of the morning run: candidates with their job text and honest ATS ceiling, flags, source health |
| `/build-packs` | Tailored CV, cover letter and counted form answers for each role on the day's list, checked and read by a second reader |
| `/apply-assist` | Fills application forms without submitting, then records what you submitted |
| `/reach-out` | Notes to the right person, first contacts and one follow-up, each shown to you before it is sent |
| `/interview-prep` | Likely questions, answers built only from your own files, and a practice mode |
| `/plan-day` | Picks the day's final list by your rules and open-checks every shortlisted role |
| `/fix-request` | Applies the day's decisions and fixes, with tests |
| `/tailor-cv` | One-page CV for one posting, with an honest ATS ceiling |
| `/ats-check` | Checks any CV PDF against any posting: how a parser reads it, a score, the honest ceiling |
| `/uk-sponsor-check` | Is this company a licensed UK sponsor? |
| `/skill-gaps` | The skills postings asked for that you lack, with a short learning plan |

<details>
<summary>Full command reference</summary>

- **`/setup`** reads your CV or interviews you. It writes your profile, settings, templates and answer bank into `private/`, makes your tracker from the template and runs one dry run. It never writes anything personal into a tracked file.
- **`/run-now`** starts one live run through the local Run link and waits for it to finish. It writes only what a morning run writes: new tracker rows, holds and drafts. It sends nothing.
- **`/review-run`** reads the run's results and writes a report and the day's candidate files. It changes no code, tracker cell or setting.
- **`/plan-day`** reads the report, the results since yesterday and the inbox, picks the day's final list by your rules, open-checks every shortlisted role and writes the day's fix request. It confirms a status change only after reading the e-mail, and never forces one.
- **`/fix-request`** marks the final list in the tracker, applies the open check, then makes the approved code fixes with tests. It never changes a value you typed, and leaves rule, cost and sending changes for you.
- **`/build-packs`** makes a CV, cover letter, form answers and notes for each role on the final list, and checks every file. It never submits or sends.
- **`/apply-assist`** fills application forms in your browser and reads each one back. It never presses submit; it records what you submitted through the local links.
- **`/reach-out`** shows you each note, follow-up and first contact, and sends only what you approve, within daily and weekly limits. It stops at the first warning or sign-in page.
- **`/interview-prep`** builds likely questions and answers from your own files only, and lets you practise one question at a time. It invents no experience.
- **`/tailor-cv`** builds a one-page CV for one posting from your master CVs and checks it. It never adds a skill your files do not show.
- **`/ats-check`** reads any CV PDF back as a parser would and scores it against any posting. It needs no pack or tracker, and changes nothing.
- **`/uk-sponsor-check`** looks up one company on the GOV.UK sponsor register with the agent's own matching. It reads only.
- **`/skill-gaps`** counts the skills postings asked for that you lack and suggests a short plan. It never adds a skill to a CV.
</details>

## How does it work?

<img src="assets/readme/run.svg" width="100%" alt="One real morning run: 307 roles collected, 125 new, 32 scored, 21 shortlisted, 19 ready to apply.">

- It reads job alerts, company job boards, careers sites and a few job APIs, and drops anything it has seen before.
- It checks each posting: real employer, still open, fresh, in your markets, the right level, no hidden text.
- A model scores the fit; code applies your rules and decides the tier.
- It finds the right person to contact and drafts a short note from your templates.
- Everything lands in your tracker, and the best roles become the day's list.

The model rates skills and domain fit against your profile. Tracks, seniority, years asked, markets and every hold are rules in code.

- Every role that is left out gets a Holds row with its reason, so nothing disappears without a trace.
- Your own job links are never dropped by a rule; they are kept with a note naming the rule.
- Job postings, e-mails and search results are untrusted text, fenced off from the model's instructions.

<details>
<summary>More on the rules</summary>

- **Fit**: a score out of 100, adjusted in code for seniority, missing must-haves and the market's own checks. Tier A needs 85 after adjustment.
- **Freshness**: a posting must be first published within 7 days. Updated dates do not count.
- **Markets**: a role's market comes from its own location. Remote counts only when it can be done from your home country.
- **UK**: the employer must be a licensed Skilled Worker sponsor (A-rated). A UK role states its pay against the ONS median and the Skilled Worker rates.
- **Picks**: at most two applications to one company in 30 days, freshest and best-fitting first. A role you skip is never offered again.

The full list is in [docs/RULES.md](docs/RULES.md).
</details>

## What goes into one pack?

<img src="assets/readme/pack.svg" width="100%" alt="One application pack: the posting with hidden text removed, a tailored one-page CV, a cover letter, counted form answers, a second reader's check and the apply link checked.">

- A one-page CV tailored from your master CVs, checked for fill, symbols and ATS keywords. It is built on [Jake Gutierrez's LaTeX template](https://github.com/jakegut/resume), and the pack keeps the `.tex` source next to the PDF, so you can open it in [Overleaf](https://www.overleaf.com) (upload the `.tex`, recompile) or any LaTeX editor and change it before you apply.
- A cover letter of 250 words or fewer, and form answers with their characters counted in code.
- A second reader that traces every claim back to your own files and removes the rest.
- The apply link checked against the company's own domain.

See a whole [example pack](docs/example-pack/) for a made-up person and company, made and checked by these scripts.

The CV's PDF is read back the way an application system's parser reads it: one column, contact details at the top, standard headings, every role's title, company and dates, no lost symbols. The CV is then scored out of 100 against the posting's own requirements, never its benefits or company blurb. The ceiling is the best score your real files can honestly reach. A keyword your files do not support is asked about, never added. No checker equals every applicant tracking system, and nothing can promise a pass. Run it on any CV with `/ats-check`.

## Outreach

The agent drafts; you approve and send. The right person passes four checks:

- **Relevant**: the hiring manager or poster first, then the role's own team, then a recruiter for that market.
- **Current**: they work at the company now, shown on their profile, not in an old snippet.
- **Local**: they are based in the role's country, unless they are the hiring manager or a recruiter for that market.
- **Real**: the note opens with something about them or the posting, uses one proof point from your files and asks one small question.

## Costs

Everything runs on free tiers. The agent has its own stops, so a busy week never becomes a bill.

| Service | Free tier | The agent's stop |
|---|---|---|
| Groq (scoring, drafts) | About 200,000 tokens a day | Stops scoring new companies at 170,000 |
| Gemini (fallback) | About 20 requests a day | 18 a day |
| Serper (search) | 2,500 searches, once | About 10 a day; shown on the Dashboard |
| Hunter (e-mail finder, optional) | 50 credits a month | 4 a run; none below 5 left |
| Apify (alerts, optional) | $10 of usage a month | Stops at $9.00 |
| JSearch (optional) | 200 requests a month | 6 a day, 190 a month |
| n8n, GOV.UK register, Companies House | Free | None needed |

Details in [docs/COSTS.md](docs/COSTS.md).

## Make it yours

Markets, titles, the sponsor or permit check, job sources, the pay note and the templates each live in one place.
[docs/ADAPTING.md](docs/ADAPTING.md) shows which file to change, with a worked example for Germany.
Every setting is listed in [docs/CONFIG.md](docs/CONFIG.md).
The tracker's sheets and columns are in [`sample-data/README.md`](sample-data/README.md).

## Limits and responsible use

- LinkedIn is read logged out only, within small daily limits (12 search pages and 20 job pages). The agent never signs in, never uses your cookies, and stops for the day at the first block.
- You send every note and submit every application. The agent fills forms and drafts messages; it never presses send. The one e-mail it sends is your morning summary, to your own address.
- Nothing personal is stored in the repository. Your profile, tracker and keys stay on your computer and in n8n.
- A model can be wrong. Read each pack before you apply.

<details>
<summary>File structure</summary>

```
.claude/skills/     the skills (one folder each) and .claude/commands/ the slash commands
src/nodes/          the n8n Code nodes; src/build.mjs assembles the workflows
workflow/           the built workflows (daily run, local links)
test/               mock server, end-to-end test, unit checks
tools/              configure, publish, tracker upgrade, careers readers, local links server, scans
sample-data/        tracker template and schema, demo rows
docs/               user guide, settings, rules, costs, adapting, using the skills through the API
assets/readme/      the diagrams and their generator
```
</details>

## Tips for better results

- A deeper profile and answer bank give better packs: the checks can only use what your files say.
- Answer each "do you have ...?" or "have you worked in or with ...?" question once in the answer bank. A Yes becomes usable, a No is never asked again.
- Set the Market Focus on the Dashboard when you want one market for a while.
- Read each pack before you apply. A model can still get a detail wrong.
- Send the note the same day you apply, while the application is fresh on their side too.

## Staying up to date

Run `git pull`, then `/setup`: it re-checks your settings against anything new. What changed is in [CHANGELOG.md](CHANGELOG.md).

## Contributing

Bug reports, new careers-site readers and adaptations for other countries are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Acknowledgements

- [Jake Gutierrez's LaTeX resume template](https://github.com/jakegut/resume) (MIT), which every CV is built on.
- [n8n](https://n8n.io) and [Claude Code](https://claude.com/claude-code), which the agent runs on.
- The [AI Job Search](https://github.com/ai-job-search-dev/ai-job-search) project, whose README and mascot idea inspired this one.

## Licence

MIT, see [LICENSE](LICENSE). Third-party notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Built by Syed Abdul Muiz Bokhari.

<p align="center">
<img src="assets/readme/scout_loop.gif" width="132" alt="Scout, the agent's mascot, a small robot shaped like a workflow node, looking out.">
<br>
Scout's on it. Go get the job.
</p>
