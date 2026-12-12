"""Checks echo_check.py (6 Dec 2026, item 4) on made-up files: 5-word overlaps, allowed runs, style words, tool spelling,
sections for the user left out. Usage: python3 test/check_echo.py"""
import pathlib, subprocess, sys, json
ROOT = pathlib.Path(__file__).resolve().parent.parent
EC = ROOT / ".claude/skills/tailor-cv/echo_check.py"
FX = ROOT / "test/fixtures/echo"
fails = 0
def ok(c, m):
    global fails
    print(("PASS " if c else "FAIL ") + m)
    fails += 0 if c else 1
def run(*files, title="Junior Revenue Analyst"):
    p = subprocess.run([sys.executable, str(EC), str(FX / "job_description.txt"), *[str(FX / f) for f in files], "--title", title, "--json"], capture_output=True, text=True)
    return p.returncode, json.loads(p.stdout.rsplit("ECHO RESULT", 1)[0])
code, bad = run("answers_bad.md")
r = bad["results"][0]
texts = [o["text"] for o in r["overlaps"] if not o["allowed"]]
ok(code == 1, "a file that echoes the posting fails (exit 1)")
ok(any("one of the largest fine food retailers" in t for t in texts), "the company blurb run is printed and fails")
ok(any("weekly trading dashboards in power bi" in t for t in texts), "a copied duty sentence fails even with tool names inside it")
ok(not any("explain why a number moved" in t for t in texts), "a 'Check before applying' section is not checked")
ok({"fast-paced", "own the outcome"} <= {s["word"] for s in r["style"]}, "the posting's style word and a values phrase are flagged")
ok(any(t["tool"] == "HubSpot" and t["written"] == "Hubspot" for t in r["tool_forms"]), "a tool written another way than the posting (Hubspot) is flagged")
code, good = run("answers_good.md")
g = good["results"][0]
ok(code == 0 and g["fails"] == 0, "an answer in its own words passes")
ok(any(o["allowed"] and "pay figures" in o["as"] for o in g["overlaps"]), "the posting's pay figures quoted back are allowed")
ok(any(o["allowed"] and "tool" in o["as"] for o in g["overlaps"]) or not g["overlaps"], "a run of tool names only (Excel, SQL and Power BI) is allowed")
_, t = run("answers_good.md")
ok(all("right to work" not in o["text"] or o["allowed"] for o in t["results"][0]["overlaps"]), "the UK right-to-work sentence is fixed wording, allowed")
# links are skipped. A posting writing "AI" and a CV whose repo link is github.com/<user>/ai-job-search-agent pass;
# the same lowercase "ai" written in prose is still flagged.
import tempfile
with tempfile.TemporaryDirectory() as d:
    d = pathlib.Path(d)
    (d / "jd.txt").write_text("Junior Revenue Analyst at Pebblebrook Foods. You will use AI tools and SQL to build revenue reports for the sales team.\n", encoding="utf-8")
    (d / "cv.tex").write_text("\\begin{document}\n\\resumeItem{Built an AI agent in n8n: \\href{https://github.com/exampleuser/ai-job-search-agent}{github.com/exampleuser/ai-job-search-agent}}\n\\end{document}\n", encoding="utf-8")
    (d / "notes.md").write_text("## Note\nHi Sam, the repo is at github.com/exampleuser/ai-job-search-agent and my profile is linkedin.com/in/example-person.\n", encoding="utf-8")
    (d / "prose.md").write_text("## Note\nHi Sam, I built an ai agent that reads job boards.\n", encoding="utf-8")
    def run2(f):
        p = subprocess.run([sys.executable, str(EC), str(d / "jd.txt"), str(d / f), "--title", "Junior Revenue Analyst", "--json"], capture_output=True, text=True)
        return json.loads(p.stdout.rsplit("ECHO RESULT", 1)[0])["results"][0]
    for f in ("cv.tex", "notes.md"):
        r = run2(f)
        ok(not any(t["tool"] == "AI" for t in r["tool_forms"]), f"{f}: the lowercase repo link (https:// and bare github.com/...) is not read as the posting's AI written wrongly")
    r = run2("prose.md")
    ok(any(t["tool"] == "AI" and t["written"] == "ai" for t in r["tool_forms"]), "prose that writes 'ai' in lower case is still flagged")
with tempfile.TemporaryDirectory() as d:
    d = pathlib.Path(d)
    (d / "jd.txt").write_text("Events Analyst at Pebblebrook Foods. Our trade show runs at ExCel London each spring. You will build reports in Excel and HubSpot.\n", encoding="utf-8")
    (d / "cv.md").write_text("## Note\nHi Sam, I build weekly reports in Excel and keep the Hubspot pipeline clean.\n", encoding="utf-8")
    p = subprocess.run([sys.executable, str(EC), str(d / "jd.txt"), str(d / "cv.md"), "--title", "Events Analyst", "--json"], capture_output=True, text=True)
    r = json.loads(p.stdout.rsplit("ECHO RESULT", 1)[0])["results"][0]
    ok(not any(t["written"] == "Excel" for t in r["tool_forms"]), "a venue name ('ExCel London') is not read as the posting's spelling of Excel")
    ok(any(t["tool"] == "HubSpot" and t["written"] == "Hubspot" for t in r["tool_forms"]), "a real tool spelling in the same posting (HubSpot) is still checked")
print(f"\n{fails} FAILED" if fails else "\nALL PASSED")
sys.exit(1 if fails else 0)
