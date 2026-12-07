---
name: skill-gaps
description: "Weekly report of the skills that job postings asked for and the user lacks, ranked by how often they held back good roles, with a rough size and a short learning plan for the top ones. Read only; never adds a skill to a CV. Use for 'skill gaps', 'what should I learn', 'weekly report', or /skill-gaps."
allowed-tools: Read, Write, Bash
---

# Skill gaps

A read-only weekly report. It never adds a skill to a CV, the answer bank or the profile. A gap is closed only by real work, and then the user records it.

1. Run `python3 tools/skill_gap_report.py --date <today>` from the repository folder. It reads the run's strengths-and-gaps files and the ATS misses of the last 30 days (Tier A and B postings only). It writes `private/reports/skill_gaps_<today>.md`: the top 10 gaps with counts, the roles each one held back, and a rough size (a week, a month, longer).
2. For the top three gaps, add a short learning plan to the report:
   - one free course or official tutorial;
   - one small project the user could do and then put on a CV truthfully;
   - the time it takes.
   Free resources only; never sign the user up for anything.
3. Say which gaps the answer bank already answers "No" to. Those stay gaps until the user does the work.
4. Reply in four to six lines: the top three gaps with their counts and size, and the report path.
