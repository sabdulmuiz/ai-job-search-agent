"""Checks tools/skill_gap_report.py (6 Dec 2026, item 17) on made-up strengths_gaps files. Usage: python3 test/check_skill_gaps.py"""
import json, pathlib, subprocess, sys, tempfile
R = pathlib.Path(__file__).resolve().parent.parent
fails = 0
def ok(c, m):
    global fails
    print(("PASS " if c else "FAIL ") + m); fails += 0 if c else 1
with tempfile.TemporaryDirectory() as d:
    d = pathlib.Path(d); fd = d / "files"; fd.mkdir(); apps = d / "apps"; (apps / "2026-12-06").mkdir(parents=True); out = d / "reports"
    rows = {str(i): {"company": f"Example Co {i}", "role": "Revenue Analyst", "fit": 80, "strengths": ["SQL"], "gaps": ["Experience with Looker", "3+ years of Python"] if i < 4 else ["Jira"]} for i in range(1, 7)}
    (fd / "strengths_gaps_2026-12-05_r1.json").write_text(json.dumps({"rows": rows}))
    (fd / "strengths_gaps_2026-10-01_r1.json").write_text(json.dumps({"rows": {"99": {"company": "Old Co", "role": "x", "gaps": ["Tableau"]}}}))
    (apps / "2026-12-06" / "pipeline.json").write_text(json.dumps({"rows": [{"id": i, "tier": "B" if i % 2 else "A", "status": "Shortlisted", "fit": 80} for i in range(1, 7)]}))
    # made-up own files (Excel shown), two packs with ATS ask/gap keywords and a "do you have" question
    own = d / "own"; (own / "private/cv/masters").mkdir(parents=True); (own / "private/Applications").mkdir(parents=True)
    (own / "private/cv/masters/cv.tex").write_text("\\resumeItem{Built forecasts in Excel and SQL}")
    (own / "private/Applications/answer_bank.md").write_text("## 9. Tools\n- HubSpot\n## 12b. Decisions\n- Clay: Yes.\n- Jira: No.\n")
    for i, (n, link) in enumerate([("Alpha_Analyst", "https://jobs.example/1"), ("Beta_Analyst", "https://jobs.example/2")], 1):
        f = apps / "2026-12-06" / n; f.mkdir()
        (f / "answers.md").write_text(f"# x\n\n- Company: Example Co {i}\n- Role: Revenue Analyst\n- Job link: {link}\n\n## ASK\n- ASK: do you have Machine Learning?\n")
        (f / "ats_report.txt").write_text("  (c) Tableau: ASK: do you have Tableau?\n  (d) budgeting: gap: answered No\n  (c) Excel: ASK: do you have Excel?\n  (c) AI: ASK: do you have AI?\n")
    (apps / "2026-12-06" / "pipeline.json").write_text(json.dumps({"rows": [{"id": i, "tier": "B" if i % 2 else "A", "status": "Shortlisted", "fit": 80, "job_link": f"https://jobs.example/{i}"} for i in range(1, 7)]}))
    long_gap = "Experience running a quarterly business review programme for enterprise accounts across EMEA regions"
    rows["5"]["gaps"] = [long_gap]
    (fd / "strengths_gaps_2026-12-05_r1.json").write_text(json.dumps({"rows": rows}))
    p = subprocess.run([sys.executable, str(R / "tools/skill_gap_report.py"), "--files-dir", str(fd), "--apps", str(apps), "--date", "2026-12-06", "--out", str(out), "--own", str(own)], capture_output=True, text=True)
    t = (out / "skill_gaps_2026-12-06.md").read_text()
    ok(p.returncode == 0 and "From 6 roles" in t and "of 2 packs" in t, "only the last 30 days count (the October file is left out); packs are counted")
    ok("| looker | 3 | 2 | small |" in t and "| python | 3 | 2 | large |" in t and "| jira | 2 | 0 | small |" in t, "gaps are counted by skill (wording removed), with the Tier B or not-picked count and a rough size")
    ok("| tableau | 2 |" in t and "| budgeting | 2 |" in t, "the ATS ask (c) and gap (d) keywords of every pack count")
    ok("| ai / machine learning | 2 |" in t and "| ai |" not in t and "| machine learning |" not in t, "AI and machine learning are one skill; the open \"do you have\" question counts")
    ok("excel" not in t.split("Left out")[0].lower() and "| excel |" not in t and "Left out because your own files already show them: excel" in t, "a skill your files show (Excel) is never listed")
    ok(long_gap.lower().replace("experience ", "", 1) in t.lower() or "running a quarterly business review programme for enterprise accounts across emea regions" in t.lower(), "a long label is never cut")
    ok(t.index("| looker |") < t.index("| jira |") and t.index("| python |") < t.index("| tableau |"), "ranked by roles, then by Tier B or not picked")
    ok("Tier B" in t and "never added to a CV" in t, "each gap lists the roles it held back; the report says it never adds a skill to a CV")
print(f"\n{fails} FAILED" if fails else "\nALL PASSED")
sys.exit(1 if fails else 0)
