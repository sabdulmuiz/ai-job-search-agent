---
name: reach-out
description: "Write and send (after approval) notes to the right person for roles the user has applied to: LinkedIn notes, alumni first messages, first contacts, one follow-up, and a tidy-up of old pending invitations. Shows every draft for approval before anything is sent. Use for 'send my notes', 'follow-ups', 'first contacts', 'alumni', 'pending invitations', or /reach-out."
allowed-tools: Read, Bash, Glob, Grep
---

# Reach out

Notes to the right person, in the user's own words, sent only after the user approves the exact text. LinkedIn is used in the user's own signed-in browser (Claude in Chrome) at a person's pace. The agent itself never signs in to LinkedIn.

Read `private/Applications/outreach_templates.md` first (made from `templates.md` in this folder by `/setup`). Every rule there applies.

## Safety (every mode)

- One page at a time. At least 2 minutes between invitations, at most 10 an hour, 20 in any 24 hours and 100 in any 7 days. Count on LinkedIn's sent-invitations page before sending. Messages to existing connections do not count.
- Stop for the day at any warning, limit message, CAPTCHA, security check, sign-in prompt or 429. Never retry around a block.
- Never like, comment, follow, endorse or change anything else.
- A company that asks applicants not to contact staff gets nothing, follow-ups included.

## The right person (all four checks, read from the profile)

1. **Relevant**, in this order:
   - the hiring manager or the person who posted the job;
   - someone in the role's own team;
   - a recruiter who hires for that function or market;
   - only as a stated fallback, a team that works with the role every day.
   Never legal, finance, engineering or HR outside recruiting, unless the role's title names that function.
2. **Company**: they work at the role's company now. Not a former job, a sister company or an agency.
3. **Country**: they are based in the role's country. The exceptions are the hiring manager or poster, and a recruiter whose title covers that market.
4. **Active**: 200 connections or followers at least; 500 or more is better.

If no one passes all four, skip the role and say so.

## What to send

- Start from the pack's text (`notes.md`, `outreach.md`, the follow-up drafts). Make it fit the template for the kind of contact.
- Open with one thing about this person or this posting that could not be sent to anyone else.
- One proof point and one number at most, from the user's files only.
- No referral ask in a first message. Connection notes are 300 characters at most, including the sign-off.
- The sign-off goes in first messages only.
- Never the same proof sentence or opening to two people at one company.
- Show all of the day's drafts in one table: person, title, company, location, connections, why relevant, the exact text and its length. Wait for "send all" or edits. Send exactly what was approved.

## Modes

- **Notes for applied roles.**
  1. Open `http://localhost:5681/refresh-notes?date=<date>`.
  2. Work only on `notes.md` entries marked READY.
  3. Send the approved notes.
  4. Open `http://localhost:5681/mark-sent?date=<date>&ids=<IDs sent>`.
- **Alumni first message** (top-ranked roles, after applying). Find one alum who passes the checks, on the school's alumni page or among existing connections. Send the template's first message, a question with no referral ask. Log it: `http://localhost:5681/log-outreach?date=<date>&pid=<ID>&type=Alumni%20referral&name=...&title=...&profile=...&sent_as=invitation|message`.
- **Follow-ups and first contacts.** Open `http://localhost:5681/followups-due?date=<date>`.
  - Section A lists follow-ups that are due. A follow-up is one message to a connection, at least 7 days after both the first note and their acceptance; an alum's second message goes 3 working days after they accept. Never follow up a pending invitation. Log it with `type=Follow-up&sent_as=message&row=<row>`.
  - Section B lists applied roles with no contact yet. Find the person on the company's People tab, filtered by location and team. Log it with `type=Note`.
- **Old pending invitations.** On the sent-invitations page, list those pending 21 days or more. Withdraw only the people the user names, one at a time.

End every session with one table: ID, company, person, kind, why relevant, sent or skipped (why), the tracker link's reply, invitations in the last 24 hours and 7 days.
