---
name: tailor-cv
description: "Tailor a one-page, ATS-friendly LaTeX CV to one job description, built only from the user's own master CVs, then check it (page fill, symbols, market rules, title, ATS keywords with an honest ceiling, echo of the posting's wording). Use when asked to tailor a CV, when a tracker row says CV Version Tailored, or /tailor-cv."
allowed-tools: Read, Write, Edit, Bash, Glob, Grep
---

# Tailor CV

A one-page LaTeX CV for one job description, built only from the user's own master CVs. It must rank well with application systems and read well to a person. All personal content lives outside this skill, so the skill can be shared.

## 1. The user's files

- `private/cv/profile.md`: name, phone, e-mail, the header location for each market, education, background, target roles, which master CV goes with which track, and the fixed figures to show in each market's currency.
- `private/cv/masters/*.tex`: the master CVs. They are the only source of truth.
- `private/cv/achievements.md` (optional): more real achievements. Follow its own first lines on what may be used.
- `private/Applications/answer_bank.md`: the tools list says what may be claimed and how it is named. A tool answered "No" is never claimed.

If there are no master CVs, stop and ask for them. Never write a CV from memory.

## 2. Master or tailored

Map the role to a track with the profile's table.
- If the master already covers the posting's main requirements, recommend sending it as it is, in two lines.
- Tailor when the posting stresses skills the master underplays, or when the role sits between two tracks.

## 3. Rules that never bend

- Use only experiences, numbers, tools and facts from the masters, `achievements.md`, the profile or the answer bank. Never invent, inflate or combine numbers.
- Money: US dollars as the masters state them, or the market's fixed figure from the profile's table, written exactly. Never convert at a rate. `check_cv.py` fails any other non-USD figure.
- No visa or work-permit wording, except for a market where the profile gives an exact sentence (for the UK: "Have the right to work in the UK." at the end of the summary, only if true). `check_cv.py` checks it by market.
- No photo, age, LinkedIn link or other personal details beyond the header.
- The header location follows the profile's rule for the role's market.
- The phone follows the profile's phone rule for the role's market, when the profile has one (for example a local number for one market only); `check_cv.py` fails a CV with the other market's number.

## 4. Format

Start from the masters' preamble ([Jake Gutierrez's template](https://github.com/jakegut/resume), MIT; see THIRD_PARTY_NOTICES.md), with these settings:
- 11pt; 12pt only as the last fill step, and never smaller than 11pt.
- Fixed margins.
- Justified body text.
- Section order: Header, Summary, Professional Experience, Projects (optional), Skills, Education.
- Header items separated by `\hspace{14pt}`, with the e-mail as plain text.
- No `|` characters and no `--`. Every date range is written "Jul 2023 - Apr 2025": a plain hyphen with a space on each side.
- The file is UTF-8, with `\pdfinterwordspaceon`, T1 fonts, `lmodern` and `textcomp`.
- Bullets sit one line apart: `\resumeItemListStart` uses `itemsep=0pt,parsep=0pt,topsep=4pt`.

Put `% Market: <market>` and `% Title: <the posting's title>` before `\begin{document}`.

## 5. Content

- **Summary**: two or three sentences. It opens with the posting's exact title plus "candidate with", but only when that title truthfully describes the user. Then the years and breadth of experience, the domain strengths and one standout number.
- **Experience**: two to four bullets for each of the two most recent roles, two or three for older ones, 10 to 16 in all.
  - Each bullet is Challenge, Action, Result: a strong verb first, with a number in the result wherever the source has one.
  - No opening verb more than twice in the CV.
- **Bold**: one to three words on 30 to 40 percent of bullets, standout results only.
- **Skills**: Technical Skills, Soft Skills and Tools & Technologies. Add a Certifications line only for real certifications.
- **Echo**: never copy the posting's bullets or style words. Name tools exactly as the posting writes them, and only where the sources support them. Never use a run of five or more words from the posting.

## 6. Fill the page

The text ends 93 to 95 percent down the page. Fill in this order, stopping at the target:
1. more real bullets from the sources;
2. a Certifications line or a real project;
3. 12pt, cutting the weakest lines until it fits.

Never fill with invented content.

## 7. Check and loop

1. Plan first: `python3 .claude/skills/tailor-cv/ats_check.py --plan <job_description.txt> --title "<title>" --sources .`. It returns the posting's keywords in four classes, a Soft Skills line and the CEILING: the best score an honest CV can reach.
   - (a) reword: the user has it, worded differently. Always reword.
   - (b) add: the sources have it. Add it in a real sentence.
   - (c) ask: no source supports it. Never add it; write the question `ats_check.py` gives: "ASK: do you have <tool>?" or, for an area of work, "ASK: have you worked in or with <area>?".
   - (d) answered No in the answer bank. Never add it and never ask again.
2. Write the `.tex` in `private/cv/tailored/`. Run `python3 .claude/skills/tailor-cv/check_cv.py --title "<title>" <file.tex>` from the CV's folder.
   - It builds the PDF in a temporary folder and names it from the profile's PDF name.
   - It checks one page, the fill (90 percent at least), the bullet gaps, the symbols as an application system reads them, the market rules and the title.
   - Fix every FAIL and run it again until it prints `RESULT: PASS`.
3. ATS: `python3 .claude/skills/tailor-cv/ats_check.py <cv.pdf> <job_description.txt> --title "<title>"`. 75 or more passes; 60 to 74 is a warning; under 60 fails.
4. Re-tailor at most twice, until no (a) or (b) keyword is missing or the score reaches min(85, ceiling). A score under 75 with only (c) and (d) missing is "at its honest ceiling". Keep the best version that passes `check_cv.py`.
5. Echo: `python3 .claude/skills/tailor-cv/echo_check.py <job_description.txt> <cv.tex> --title "<title>"`. Reword every overlap it flags.

Light tailoring (pack ranks 11 to 15, in place of the plain send copy): start from the market's send copy and change only the Summary's first sentence (the title, plus one clause on the role's focus), the Skills lines and at most three bullets, in the posting's terms you can support. One pass, then `check_cv.py` and `ats_check.py`. Save it as a tailored file with a `% CV Version: Light tailored` comment line; the pack gives CV Version "Light tailored".

A CV that fails `check_cv.py`, or was never checked, is never handed over or put in a pack.

## 8. Report

The file paths (the `.tex` and the PDF; say the `.tex` opens in Overleaf, https://www.overleaf.com, or any LaTeX editor for changes by hand), the FILL line, the ATS line ("ATS score N (verdict), ceiling M, missing: ..."), the masters used, the main keywords covered, and every requirement the user's real experience does not cover. Do not invent those.
