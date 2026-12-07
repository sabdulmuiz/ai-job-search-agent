# Costs

The agent is built to run on free tiers. It counts its own use and stops before a limit, so a busy week never becomes a bill. It never upgrades a plan or adds billing. Check each provider's current limits; they change.

| Service | Used for | Free tier | The agent's stop (Config) |
|---|---|---|---|
| Groq | Scoring and drafts | About 200,000 tokens a day for `openai/gpt-oss-120b`; the day is the UTC day | No new company scored past `llm.daily_budget.stop_scoring_at` (170,000); 30,000 kept for re-scoring picks; calls paced under the tokens-a-minute limit |
| Gemini | Fallback for drafts | About 20 requests a day; resets at midnight Pacific | `daily_requests` (18) |
| Serper | Google search: discovery, contacts, alumni | 2,500 searches, once | Discovery weekly; about 10 contact searches a run (`contact_serper_cap`); credits left shown on the Dashboard, warning under 300 |
| Hunter (optional) | Work e-mail of a chosen contact | 50 credits a month | `hunter_daily_cap` (4) a run; none once 5 or fewer are left |
| Apify (optional) | LinkedIn alert searches, Indeed, job details | $10 of usage a month | Monthly budgets per job (`sources.apify.budgets`); nothing runs once the month reaches `stop_usd` ($9.00) |
| JSearch (optional) | Job API | 200 requests a month | `per_day` (6), `month_cap` (190) |
| Companies House (optional) | UK company status | Free | Cached 30 days |
| GOV.UK sponsor register, IND register, ONS pay tables | Sponsor checks, pay note | Free | One download a run |
| n8n (self-hosted), OneDrive, Outlook | Runs, tracker, alerts | Free | None needed |

## What a typical day uses

- Groq: 60,000 to 170,000 tokens, depending on how many companies are due.
- Serper: about 10 searches.
- Hunter: up to 4 credits.
- Apify: a few cents.
- JSearch: 6 requests.

The Runs tab records each run's use, and the Dashboard shows what is left.

## When a limit is reached

- **Model limit**: roles wait in Holds as "Not scored today: model limit" and are scored on the next run. Drafts for roles already scored still run.
- **Search or e-mail credits**: the step is skipped with a Holds line. The rest of the run goes on.
- **Apify**: past its monthly stop, alert searches pause until the next cycle. Job boards, careers sites and alert e-mails still run.
