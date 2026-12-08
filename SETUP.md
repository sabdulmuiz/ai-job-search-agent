# Setup

About an hour the first time. The `/setup` skill in Claude Code walks you through every step below and writes your private files for you; this page is the same guide on paper. Each step ends with a check.

| Step | What you do | Time |
|---|---|---|
| 1 | Install the tools | 10 min |
| 2 | Make your tracker | 5 min |
| 3 | Register n8n with Microsoft | 20 min |
| 4 | Get your free API keys | 10 min |
| 5 | Create the credentials in n8n | 10 min |
| 6 | Your profile and settings | 15 min |
| 7 | Build, configure, publish, dry run | 5 min |
| 8 | The morning schedule | 5 min |

Your own files go in `private/`, which git ignores: your profile, CVs, answer bank, settings and the configured workflows. Keys go into n8n only, never into a file.

## 1. Install the tools

- Node.js 24 or later (`node -v`) and Python 3 (`python3 --version`), then `npm install` in the repository folder.
- n8n: `npm install -g n8n`, then `n8n start` and open http://localhost:5678 to create the owner account.
- Claude Code, opened in the repository folder.
- For CVs: a LaTeX install with `pdflatex` (MacTeX or TeX Live). For careers sites that build their job list in the browser: `npx playwright install chromium`.

**Check:** n8n's page loads, and `node src/build.mjs` prints the two workflows' node counts.

## 2. Make your tracker

```bash
pip install openpyxl
python3 tools/upgrade_tracker.py sample-data/job_search_tracker_template.xlsx private/my_tracker.xlsx
```

Upload `private/my_tracker.xlsx` to OneDrive, and upload the template a second time as your test copy (dry runs write only there). Open each in Excel for the web: the workbook ID is the part of the address after `resid=` up to the next `&` (write `%21` as `!`).

Add your target companies to the Target Companies table: `Company`, `Market`, `Track Fit`, `Sector`, `Status` (`To research`), and `Careers Page` (a Greenhouse, Lever, Ashby, Workable, SmartRecruiters or Pinpoint link works best; Workday, SuccessFactors, Oracle, iCIMS and other careers systems work too). For the first run keep three to five rows at `To research`.

Already have a tracker? Run the same command on your own file: it keeps your rows, colours, drop-downs and formulas, and adds the agent's tables and columns.

**Check:** you have two workbook IDs, and the tracker shows the Pipeline, Outreach, Target Companies, Holds and Runs tabs.

## 3. Register n8n with Microsoft

1. Go to entra.microsoft.com with the account that owns the OneDrive. (No directory? Sign up for the free Azure tier with the same account first; it is not charged.)
2. **App registrations > New registration**:
   - Name: `n8n`.
   - Account types: any organisational directory and personal Microsoft accounts.
   - Redirect URI: platform **Web**, `http://localhost:5678/rest/oauth2-credential/callback`.
3. Copy the **Application (client) ID**. Then go to **Certificates & secrets > New client secret** and copy the **Value**; it is shown only once.

**Check:** you have a client ID and a secret.

## 4. Get your free API keys

| Service | Where | Free tier |
|---|---|---|
| Groq | console.groq.com > API Keys | About 200,000 tokens a day for `openai/gpt-oss-120b` |
| Gemini | aistudio.google.com > Get API key | About 20 requests a day on the model in Config |
| Serper | serper.dev | 2,500 searches, once |
| Hunter (optional) | hunter.io > API | 50 credits a month |
| Apify (optional) | apify.com > Settings > Integrations | $10 of usage a month |
| JSearch (optional) | rapidapi.com, JSearch | 200 requests a month |
| Companies House (optional) | developer.company-information.service.gov.uk | Free |

## 5. Create the credentials in n8n

**Credentials > Add credential**:

| Name | Type | Fields |
|---|---|---|
| `Microsoft Excel` | Microsoft Excel OAuth2 API | Client ID and secret from step 3, then **Connect my account** |
| `Groq` | Header Auth | `Authorization` = `Bearer <key>` |
| `Gemini` | Header Auth | `Authorization` = `Bearer <key>` |
| `Serper` | Header Auth | `X-API-KEY` = `<key>` |
| `Hunter` | Header Auth | `X-API-KEY` = `<key>` |
| `n8n API key` | Header Auth | `X-N8N-API-KEY` = an n8n API key (Settings > n8n API) |
| `Apify`, `JSearch` (optional) | Header Auth | `Authorization` = `Bearer <token>`; `X-RapidAPI-Key` = `<key>` |
| `Outlook Mail (agent)` (optional) | OAuth2 API on Microsoft | Mail.Read, for job-alert e-mails and inbox tracking; Mail.Send only if you want the morning summary |
| `Companies House` (optional) | Basic Auth | Your key as the user, empty password |

Each credential's page address ends in its id. `/setup` asks for each id and name and writes them to `private/settings.json`, so `tools/configure.mjs` can link every node to the right credential.

**Check:** the Microsoft credential shows "Account connected".

## 6. Your profile and settings

Run `/setup` in Claude Code. It asks about your experience, targets, markets, preferences and deal-breakers, and writes these files:

| File | What it holds |
|---|---|
| `private/profile_config.txt` | The Config blocks with your own text: `profile`, `sender_first_name`, `fallback_proof`, `outreach_templates`, `ab_test`; optional `alumni`, `currency_figures` |
| `private/settings.json` | Your home country, time zone and languages, workbook IDs, credential ids and names, dream targets, confirmed sponsor names, the summary e-mail address |
| `private/cv/profile.md`, `private/cv/masters/` | Your CV facts and master CVs, for `/tailor-cv` |
| `private/Applications/answer_bank.md`, `outreach_templates.md` | Standard answers, preferences, and your note templates |

Every other setting has a working default in `src/nodes/config.js`; the full list is in [docs/CONFIG.md](docs/CONFIG.md).

## 7. Build, configure, publish, dry run

```bash
node src/build.mjs
node tools/configure.mjs
bash tools/publish.sh
```

Restart n8n afterwards. Then open **Job Search Agent** in n8n and click **Execute workflow**. A run started from the editor is a dry run: it reads your tracker, makes no e-mail lookups and writes only to the test copy.

**Check:** in the test copy, Runs has one row of counts, Pipeline has the roles that passed, Outreach has draft notes, and Holds has every skipped role with its reason. Your own tracker is unchanged. If a node turns red, open it and read the error; most often a credential is missing.

## 8. The morning schedule

The published workflow runs every day at 07:43 in the workflow's time zone (`time_zone` in Config; change the time in the **Daily Schedule** node). On a Mac, these optional helpers keep it reliable:

| Command | What it does |
|---|---|
| `bash tools/catchup/install_catchup.sh` | Makes the private run token (`~/.job-search-agent/token`) and a catch-up run for mornings the Mac was asleep. Run `node tools/configure.mjs && bash tools/publish.sh` afterwards so the workflow knows the token |
| `sudo pmset repeat wakeorpoweron MTWRFSU 07:30:00` | Wakes the Mac at 07:30 |
| `bash tools/catchup/install_keepawake.sh` | Keeps it awake through the morning |
| `bash tools/catchup/install_run_awake.sh <workflow id>` | Keeps it awake while a run is going |
| `bash tools/catchup/install_browser_reader.sh ~/.n8n-files/job-agent` | Reads browser-built careers sites at 07:31 |
| `bash tools/catchup/install_refresh_notes.sh` | The local links (mark applied, mark sent, log outreach, set status) on `localhost:5681` |
| `bash tools/catchup/install_file_server.sh` | Serves `private/Applications` on `localhost:8000` for Claude in Chrome |

### Choosing the times

You choose when it runs. To find the day's list and packs ready when you wake, run the workflow in the early hours and build the packs after it:

- **The run.** The time is in the **Daily Schedule** node, which `src/build.mjs` writes (`triggerAtHour`, `triggerAtMinute`). Change it there, then run `node src/build.mjs`, `node tools/configure.mjs` and `bash tools/publish.sh`. A change made only in the n8n editor is replaced at the next publish.
- **The helpers.** Move them with the run: the `pmset` wake time above, and the `StartCalendarInterval` hour and minute in `tools/catchup/install_catchup.sh` (the catch-up, 07:50) and `install_browser_reader.sh` (07:31) and `install_keepawake.sh` (07:30, for 6.5 hours). Run each install script again after the change.
- **The packs.** They are a separate step, not part of the workflow. In the Claude desktop app's Code tab, add scheduled tasks that run `/review-run` and then `/build-packs` after the run, for example a 04:00 run, the review at 05:00 and the packs at 05:30. Scheduled tasks run while the app is open and the computer is awake.

`bash tools/catchup/agent_control.sh run` starts a run now (this is what `/run-now` uses); `agent_control.sh pause 2026-12-31` pauses the daily runs until a date. You can also pause from the Dashboard's control box in Excel.

## Troubleshooting

| What you see | What to do |
|---|---|
| Excel node: 401 or "AADSTS" | Reconnect the Microsoft credential; check the redirect address and that the app allows personal accounts |
| Model 401 | The Groq or Gemini credential needs `Bearer ` before the key |
| Serper or Hunter 401 | Wrong credential on that node; both use `X-API-KEY` with different keys |
| "Not scored today: model limit" in Holds | The day's Groq tokens ran out; those roles come back tomorrow |
| `publish.sh` says a workflow was saved in the editor | Copy your editor change into `src/`, rebuild, then publish again |
| Nothing ran this morning | Check the Mac was awake and n8n running; `~/Library/Logs/job-search-agent-catchup.log` |

Using the agent day to day is in [docs/USER_GUIDE.md](docs/USER_GUIDE.md).
