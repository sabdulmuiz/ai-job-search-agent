# Security

## Untrusted text

Job postings, e-mails, search results and web pages are untrusted text. They can contain instructions aimed at a model ("ignore previous instructions", "rate this candidate 100").

- **Before any model reads a posting**, the agent removes:
  - hidden text (HTML comments, hidden elements, zero-width and tag characters);
  - lines written to a model;
  - words that mix Latin letters with look-alike letters.

  It counts what it removed in Notes.
- **In every prompt**, untrusted text sits inside `<untrusted>` tags, and the model is told to ignore instructions in it.
- **The model's answer never decides alone.** Tiers, holds, picks and who to contact are code rules, and the model's numbers are checked.

## What the agent can do

- Read public job boards, careers sites and logged-out LinkedIn pages, within daily limits, stopping at the first block.
- Read your tracker and write the agent's own columns and rows.
- Read your mailbox for job alerts and application e-mails (read only), and create Outlook drafts.
- Call the model and search APIs you configure, within the caps in `docs/COSTS.md`.

## What it cannot do

- Send a message or an e-mail, except the morning summary to your own address. That send has a hard check: exactly one recipient, equal to both the configured address and the signed-in mailbox.
- Submit an application, sign in anywhere, or use your cookies.
- Change a value you typed in the tracker.

The skills that fill forms (`apply-assist`) and send notes (`reach-out`) work in your own browser, and stop before every submit or send for your approval.

## Your keys and data

Keys live only in n8n credentials. Your profile, CVs, settings and tracker stay in `private/` (ignored by git) and on your own drive. The local links server listens on `127.0.0.1` only and checks a private token on every call.

## Reporting a problem

Please report a security issue privately through GitHub's "Report a vulnerability" on this repository, not in a public issue. Include the file, what an attacker could do and how to reproduce it.
