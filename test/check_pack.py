"""Checks pack_check.py and second_reader_apply.py (6 Dec 2026, items 5, 6 and 8) on a made-up pack.
Needs pdflatex. Usage: python3 test/check_pack.py"""
import importlib.util, json, pathlib, shutil, subprocess, sys, tempfile
R = pathlib.Path(__file__).resolve().parent.parent
SK = R / ".claude/skills/tailor-cv"
spec = importlib.util.spec_from_file_location("ca", R / "test/check_ats.py")
fails = 0
def ok(c, m):
    global fails
    print(("PASS " if c else "FAIL ") + m); fails += 0 if c else 1
src = (R / "test/check_ats.py").read_text()
PRE = src.split('PRE = r"""', 1)[1].split('"""', 1)[0]
BODY = src.split('BODY = r"""', 1)[1].split('"""', 1)[0]
PLAIN = BODY.replace(" \\textendash{} ", " - ")
JD = (R / "test/fixtures/echo/job_description.txt").read_text()
ANSWERS = """# Harbourline Provisions - Junior Revenue Analyst

## Check before applying
- Asks for SQL and Power BI.

## Why this company
A food retailer selling in shops and online needs clean weekly numbers, and that is the work I enjoy most.
Characters: 0

### 300-character version
A food retailer needs clean weekly numbers; that is the work I enjoy.
Characters: 0

## Why this role
The role is mostly reporting for buyers. I have built 12 Salesforce dashboards and a weekly forecast in SQL and Excel.
Form limit: 500
Characters: 0

### 300-character version
Reporting for buyers: I built 12 Salesforce dashboards and a weekly SQL forecast.
Characters: 0

## About you
I am an analyst who likes tidy data and plain reports.
Characters: 0

### 300-character version
An analyst who likes tidy data.
Characters: 0

## Project example
I cut CRM data errors 30% with lead routing rules and a monthly data quality review.
Characters: 0

### 300-character version
Cut CRM data errors 30% with routing rules.
Characters: 0
"""
LETTER = "# Cover letter\n\nDear Hiring Team,\n\n" + "I build weekly reports that buyers use. " * 10 + "\n\nBest,\nJordan\n"
def run(*a):
    p = subprocess.run([sys.executable, *map(str, a)], capture_output=True, text=True)
    return p.returncode, p.stdout
if not shutil.which("pdflatex"):
    print("SKIP pdflatex not installed"); sys.exit(0)
with tempfile.TemporaryDirectory() as d:
    d = pathlib.Path(d); pack = d / "pack"; pack.mkdir()
    def build(body, name):
        f = d / name; f.write_text(PRE + body + f"\n% PDF: {f.stem}.pdf\n")
        for _ in range(2): subprocess.run(["pdflatex", "-interaction=nonstopmode", "-halt-on-error", f.name], cwd=d, capture_output=True)
        return f
    good, dash = build(PLAIN, "cv.tex"), build(BODY, "cv_dash.tex")
    (pack / "job_description.txt").write_text(JD); (pack / "answers.md").write_text(ANSWERS); (pack / "cover_letter.md").write_text(LETTER)
    code, out = run(SK / "pack_check.py", pack, "--cv", good, "--title", "Junior Revenue Analyst")
    ok(code == 1 and "character counts written and right" in out and "FAIL answers.md: 'Why this company' character counts" in out, "stated character counts that are wrong fail")
    code, out = run(SK / "pack_check.py", pack, "--cv", good, "--title", "Junior Revenue Analyst", "--fix-counts")
    a = (pack / "answers.md").read_text()
    ok(code == 0 and "PACK RESULT: PASS" in out, "after --fix-counts the made-up pack passes: " + "; ".join(l for l in out.splitlines() if l.startswith("FAIL")))
    first = "A food retailer selling in shops and online needs clean weekly numbers, and that is the work I enjoy most."
    ok(f"Characters: {len(first)}" in a, "counts are made in code (Why this company: %d)" % len(first))
    ok("PASS PDF: exactly one page (1)" in out and "PASS PDF: date ranges use a plain hyphen" in out and "PASS PDF: name on one line" in out
       and "PASS PDF: email on one line" in out and "PASS PDF: phone on one line" in out and "PASS PDF: section order" in out and "PASS PDF: no unmapped" in out,
       "PDF text layer: one page, plain-hyphen dates, name, phone and email whole, section order, no unmapped characters")
    code, out = run(SK / "pack_check.py", pack, "--cv", dash, "--title", "Junior Revenue Analyst")
    ok(code == 1 and "FAIL PDF: date ranges use a plain hyphen" in out, "an en dash in a date range fails the PDF check")
    # section order: Projects may come before the experience (the approved masters do that); Education before Skills fails
    sk, ed = PLAIN.index("\\section{Skills}"), PLAIN.index("\\section{Education}")
    swapped = PLAIN[:sk] + PLAIN[ed:].replace("\\end{document}", "") + PLAIN[sk:ed] + "\\end{document}\n"
    proj = PLAIN.replace("\\section{Professional Experience}", "\\section{Projects}\nJob search agent built in n8n, 2026.\n\\section{Professional Experience}", 1)
    for body, name, want, msg in ((proj, "cv_proj.tex", "PASS PDF: section order", "Projects before Professional Experience passes the order check"),
                                  (swapped, "cv_swap.tex", "FAIL PDF: section order", "Education before Skills fails the order check")):
        f = build(body, name)
        code, out = run(SK / "pack_check.py", pack, "--cv", f, "--title", "Junior Revenue Analyst")
        ok(want in out, msg + ": " + next((l for l in out.splitlines() if "section order" in l), "?"))
    # check_cv.py runs the same text-layer checks right after it builds a CV
    r = subprocess.run([sys.executable, str(SK / "check_cv.py"), "cv_dash.tex"], cwd=d, capture_output=True, text=True)
    ok("FAIL PDF: date ranges use a plain hyphen" in r.stdout and "PASS PDF: name on one line at the top" in r.stdout, "check_cv.py runs the PDF text-layer check after the build")
    long = ANSWERS.replace("An analyst who likes tidy data.", "x" * 301)
    (pack / "answers.md").write_text(long)
    code, out = run(SK / "pack_check.py", pack, "--cv", good, "--fix-counts")
    ok(code == 1 and "FAIL answers.md: 'About you' 300-character version (301" in out, "a short version over 300 characters fails")
    (pack / "answers.md").write_text(ANSWERS.replace("I have built 12 Salesforce dashboards", "I have built 12 Salesforce dashboards " + "and more " * 60))
    code, out = run(SK / "pack_check.py", pack, "--cv", good, "--fix-counts")
    ok("FAIL answers.md: 'Why this role' within the form limit" in out, "an answer over a form's stated limit fails")
    (pack / "answers.md").write_text(ANSWERS); run(SK / "pack_check.py", pack, "--cv", good, "--fix-counts")
    (pack / "cover_letter.md").write_text("Dear Team,\n\n" + "word " * 249 + "\n\nBest,\nJordan\n")
    code, out = run(SK / "pack_check.py", pack, "--cv", good)
    ok("FAIL cover_letter.md: 251 words (at most 250)" in out, "a cover letter over 250 words fails (sign-off not counted)")
    (pack / "cover_letter.md").unlink()
    code, out = run(SK / "pack_check.py", pack, "--cv", good)
    ok("FAIL cover_letter.md exists" in out, "every pack needs a cover letter")
    (pack / "cover_letter.md").write_text("Dear Team,\n\nHarbourline Provisions is one of the largest fine food retailers I know.\n\nBest,\nJordan\n")
    code, out = run(SK / "pack_check.py", pack, "--cv", good)
    ok("FAIL echo: cover_letter.md" in out, "the echo check runs inside the pack check")
    # second reader
    (pack / "cover_letter.md").write_text(LETTER + "\nI led a team of 9 analysts.\n")
    sr = {"claims": [{"file": "cover_letter.md", "text": "I led a team of 9 analysts.", "why": "no source says the candidate led a team"}],
          "must_haves": [{"requirement": "SQL", "where": "CV: Revenue Operations Analyst, bullet 1"}, {"requirement": "CIMA", "where": "gap"}],
          "edits": [{"file": "cover_letter.md", "old": "I led a team of 9 analysts.", "new": "", "kind": "remove_claim"},
                    {"file": "cv.tex", "old": "Built 12 Salesforce dashboards", "new": "Built 12 Salesforce reporting dashboards", "kind": "edit", "supported_by": "CV_Master_X: 12 Salesforce reporting dashboards"},
                    {"file": "cv.tex", "old": "Cut CRM data errors 30\\%", "new": "Cut CRM data errors 45\\%", "kind": "edit", "supported_by": ""},
                    {"file": "cv.tex", "old": "not in the file", "new": "x", "kind": "edit", "supported_by": "somewhere"}]}
    (pack / "second_reader.json").write_text(json.dumps(sr))
    notes = d / "notes.md"; notes.write_text("Invitations sent in the last 7 days: 3\n\n## 1. Harbourline - Junior Revenue Analyst\nLinked Pipeline ID 77\n- When: WAIT (not applied yet)\n")
    code, out = run(SK / "second_reader_apply.py", pack, good, "--notes", notes, "--id", "77", "--label", "Harbourline Provisions - Junior Revenue Analyst")
    ok("second reader: 1 edits applied, 1 claims removed" in out, "a supported edit and a claim removal are applied: " + out.strip().splitlines()[-1])
    ok("I led a team" not in (pack / "cover_letter.md").read_text() and "12 Salesforce reporting dashboards" in good.read_text() and "30\\%" in good.read_text(),
       "the unsupported claim is gone, the supported edit is in, the edit with no source is not")
    ok(out.count("SKIPPED") == 2, "an edit with no source and one whose old text is missing are skipped and listed")
    n = notes.read_text()
    ok("## Second reader\n\n- Harbourline Provisions - Junior Revenue Analyst (Linked Pipeline ID 77): second reader: 1 edits applied, 1 claims removed" in n and "- When: WAIT" in n,
       "notes.md gets one line under '## Second reader'; the entry's When line is untouched")
    run(SK / "second_reader_apply.py", pack, good, "--notes", notes, "--id", "77", "--label", "Harbourline Provisions - Junior Revenue Analyst")
    ok(notes.read_text().count("(Linked Pipeline ID 77): second reader") == 1, "running it again replaces the line, never adds a second")
    md = (pack / "second_reader.md").read_text()
    ok("| CIMA | gap |" in md and "I led a team of 9 analysts." in md, "second_reader.md has the must-haves table (with gaps) and the claims")
# rule 11: personal every time
_ps = importlib.util.spec_from_file_location("pk11", R / ".claude/skills/tailor-cv/pack_check.py"); PK = importlib.util.module_from_spec(_ps); _ps.loader.exec_module(PK)
with tempfile.TemporaryDirectory() as d:
    o = pathlib.Path(d) / "outreach.md"
    o.write_text("# Outreach: Fernhill Retail - Data Analyst\n\n## Contact\n\nJo Bloggs, Talent Partner @ Fernhill Retail (recruiter, template 3)\n\n## LinkedIn note\n\n"
                 "Hi Jo, I've applied for the Data Analyst role at Fernhill Retail. I built pipeline reports. Is there anything else?\nBest, Alex\n\n"
                 "Hi Sam, your post on the new pricing dashboard caught my eye, so I've applied for the Data Analyst role. I built reports.\n\n"
                 "Hi [Name], fellow grad here. I've applied for the Data Analyst role at Fernhill Retail.\n", encoding="utf-8")
    r = {c: ok_ for c, ok_, _ in PK.personal_check(o)}
    ok(r.get("personal opening: Hi Jo") is False, "rule 11: an opening that names only the role and company fails")
    ok(r.get("personal opening: Hi Sam") is True, "rule 11: an opening about the person's post passes")
    ok("personal opening: Hi [Name]" not in r, "rule 11: a template still to fill is not checked")
print(f"\n{fails} FAILED" if fails else "\nALL PASSED")
sys.exit(1 if fails else 0)
