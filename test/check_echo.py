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
print(f"\n{fails} FAILED" if fails else "\nALL PASSED")
sys.exit(1 if fails else 0)
