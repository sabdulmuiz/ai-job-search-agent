---
name: apply-assist
description: "Fill today's application forms from the packs without ever submitting, read every form back, then record what the user submitted or found closed through the agent's local links. Use for 'fill my applications', 'apply to today's list', 'I submitted ...', or /apply-assist. Runs best in Claude in Chrome, where the user's job-site sign-ins live."
allowed-tools: Read, Bash, Glob, Grep
---

# Apply assist

Fills application forms from the day's packs. **The user presses Submit, every time.**

## Files

`private/Applications/<date>/today.md` (the final list, checks, CV paths), each role's `answers.md`, and `private/Applications/answer_bank.md` (read it once per session; its decisions list says which tools the user does not have: never claim them). In Claude in Chrome, read them over the local file server (`http://localhost:8000/`, started by `bash tools/catchup/install_file_server.sh`); `file://` links do not work there.

## Hard rules

- Never click Submit, Send application or anything that sends. Leave each form filled, in its own tab.
- Never type passwords, one-time codes, bank or ID numbers. Never solve a CAPTCHA. Pause, name the tab, and wait for "continue".
- Use only facts from the answer bank, `answers.md` and the CV. Mark an unknown question [CHECK]. Never overstate years or tools.
- Decline non-essential cookies. Change no account settings. Fill only roles that are in `today.md`.
- If an apply link lands on a host that does not look like the company's live careers site (a test or staging host), stop on that role and say so.

## Steps

1. List `today.md`'s roles in rank order. Skip a role that is Applied, closed or held, or that the user says to skip.
2. For each role:
   - Read `answers.md` and follow its "Check before applying" lines.
   - Open the job link, reach the form and fill it.
   - Attach the CV from `today.md` where the form has a file field. Otherwise put its path in the table.
3. A form asks for a cover letter the pack lacks: write a short one from the pack's facts only and mark it [CHECK].
4. Read each form back from the page, not from memory. List the values you can see. Mark any field you could not confirm as [CHECK].
5. End with one table: tab, company, role, every answer entered, [CHECK] items, the CV to upload, what is left for the user. Then add a short "Add to the answer bank" list of required questions the files did not cover.
6. When the user says which roles they submitted, open `http://localhost:5681/mark-applied?date=<the day they submitted>&ids=<IDs>` in the browser and report its reply. It sets the Applied Date and Status only where they are empty.
7. When a posting turns out to be closed, open `http://localhost:5681/set-status?date=<today>&ids=<ID>&status=Expired&by=you&note=<why>`.

The local links run on the user's own computer. Open them in a browser there, never from a cloud shell or a fetch tool. If a link fails, give the user the exact address and stop.
