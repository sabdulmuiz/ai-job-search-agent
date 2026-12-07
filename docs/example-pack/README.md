# Example pack

One application pack, as `/build-packs` makes it, for a made-up person (Sam Carter) and a made-up company (Larkmoor Retail). The person, the company, the posting and every figure are invented. The files were produced and checked by the repository's own scripts; nothing here was edited by hand after the checks.

| File | What it is |
|---|---|
| [`job_description.txt`](job_description.txt) | The posting, as the agent saved it |
| [`Sam_Carter_Larkmoor_2026.pdf`](Sam_Carter_Larkmoor_2026.pdf) | The tailored one-page CV |
| [`cv.tex`](cv.tex) | Its LaTeX source, built only from the person's master CV on [Jake Gutierrez's template](https://github.com/jakegut/resume) |
| [`cv_check.txt`](cv_check.txt) | `check_cv.py`: page fill, symbols read back from the PDF, dates, the title, the UK line |
| [`ats_report.txt`](ats_report.txt) | `ats_check.py`: parsing, the score out of 100, the honest ceiling and the missing keywords, sorted |
| [`cover_letter.md`](cover_letter.md) | The cover letter, 250 words or fewer |
| [`answers.md`](answers.md) | Form answers, each with a 300-character version and its characters counted in code |
| [`outreach.md`](outreach.md) | The note for the hiring manager, with a personal opening |
| [`second_reader.json`](second_reader.json) | What a second reader with none of the drafting context returned |
| [`second_reader.md`](second_reader.md) | `second_reader_apply.py`: the must-haves table, the claims removed, the edits applied and skipped |
| [`pack_check.txt`](pack_check.txt) | `pack_check.py`: answers, letter length, echo of the posting's wording, personal opening, the PDF's text |

The `.tex` file opens in [Overleaf](https://www.overleaf.com) (upload it, recompile) or any LaTeX editor, so the CV can be changed by hand before applying.

Things to notice:

- The posting asks for CPQ. The person's answer bank says No, so the CV never claims it, the letter says so plainly, and the ATS report lists it as a gap. It is never asked about again.
- The ATS score is 90 and so is the ceiling: there is nothing true left to add. Tableau and BI are one question ("ASK: do you have Tableau (BI)?"), and quota and customer success are asked as areas of work ("ASK: have you worked in or with quota?"); none is added.
- The second reader removed four sentences no source supported (a notice period, and a cause for the forecast error that was never recorded) and skipped an edit that named no source.
- The pack check failed the first draft twice for copying five words in a row from the posting. Both places were reworded before the files above were made.

To make your own, run `/setup`, then `/build-packs` after a morning run. To check a CV you already have against any posting, run `/ats-check`.
