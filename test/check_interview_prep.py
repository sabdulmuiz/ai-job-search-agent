"""Checks interview-prep's locate.py (6 Dec 2026, item 16) on a made-up Applications folder and files_dir.
Usage: python3 test/check_interview_prep.py"""
import json, pathlib, subprocess, sys, tempfile
R = pathlib.Path(__file__).resolve().parent.parent
LOC = R / ".claude/skills/interview-prep/locate.py"
fails = 0
def ok(c, m):
    global fails
    print(("PASS " if c else "FAIL ") + m); fails += 0 if c else 1
with tempfile.TemporaryDirectory() as d:
    d = pathlib.Path(d); apps = d / "apps"; fd = d / "files"; fd.mkdir()
    day = apps / "2026-12-05"; pack = day / "Harbourline_JuniorRevenueAnalyst"; pack.mkdir(parents=True)
    (pack / "job_description.txt").write_text("Junior Revenue Analyst at a made-up retailer.")
    (day / "pipeline.json").write_text(json.dumps({"rows": [{"id": 77, "company": "Harbourline", "role": "Junior Revenue Analyst", "status": "Interview 1", "market": "UK",
        "job_link": "https://www.linkedin.com/jobs/view/4100000077/"}]}))
    (day / "candidates.json").write_text(json.dumps({"picks": [{"id": "77", "pack": str(pack), "job_link": "https://www.linkedin.com/jobs/view/4100000077/"}]}))
    (fd / "strengths_gaps_2026-12-04_run1.json").write_text(json.dumps({"rows": {"77": {"strengths": ["SQL reporting"], "gaps": ["Looker"]}}}))
    def run(*a):
        p = subprocess.run([sys.executable, str(LOC), *a, "--apps", str(apps), "--files-dir", str(fd), "--json"], capture_output=True, text=True)
        return p.returncode, json.loads(p.stdout)
    code, r = run("77")
    ok(code == 0 and r["pack"] == str(pack) and r["job_description"].endswith("job_description.txt"), "a Pipeline ID finds its pack and posting")
    ok(r["strengths"] == ["SQL reporting"] and r["gaps"] == ["Looker"], "the role's strengths and gaps come from the agent's strengths_gaps file")
    code, r2 = run("https://www.linkedin.com/jobs/view/junior-revenue-analyst-4100000077?trk=x")
    ok(code == 0 and r2["pipeline_id"] == "77", "a job link (LinkedIn, any form) finds the same row")
    code, r3 = run("77", "--make")
    f = pathlib.Path(r3["folder"])
    ok(f.name == pack.name + "_interview" and f.parent == day and (f / "prep.md").exists() and (f / "practice_log.md").exists(), "--make creates <pack>_interview beside the pack with prep.md and practice_log.md")
    (f / "prep.md").write_text("kept"); run("77", "--make")
    ok((f / "prep.md").read_text() == "kept", "--make never overwrites an existing prep.md")
    code, r4 = run("999")
    ok(code == 1 and not r4["pack"], "an unknown ID is reported as not found")
print(f"\n{fails} FAILED" if fails else "\nALL PASSED")
sys.exit(1 if fails else 0)
