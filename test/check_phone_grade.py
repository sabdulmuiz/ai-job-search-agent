"""Checks the phone-by-market rule and the MSc grade rule (11 Dec 2026) in check_cv.py and pack_check.py, on a made-up
profile and CV. A UK CV carries the UK number and never the other; any other market's CV never the UK number; "Distinction"
fails a CV, answers.md or cover letter. Usage: python3 test/check_phone_grade.py (the check_cv.py part needs pdflatex)."""
import importlib.util, pathlib, shutil, subprocess, sys, tempfile
R = pathlib.Path(__file__).resolve().parent.parent
SK = R / ".claude/skills/tailor-cv"
fails = 0
def ok(c, m):
    global fails
    print(("PASS " if c else "FAIL ") + m); fails += 0 if c else 1
_ps = importlib.util.spec_from_file_location("pk", SK / "pack_check.py"); PK = importlib.util.module_from_spec(_ps); _ps.loader.exec_module(PK)
CC = PK.cc
UKN, HOME = "+44 7700 900123", "+92 300 1234567"
PROFILE = f"""# CV profile (made up)

## Header
- Name: Jordan Sample
- Phone rule (UK roles only get the UK number):
  - UK roles: {UKN}
  - All other roles: {HOME}
- Email: jordan.sample@example.com
- Location rule:
  - UK roles: Leeds, United Kingdom
  - All other roles: Lahore, Pakistan

## Education (always last)
- Example University. MSc Data Science, Merit. 2025 - 2026
"""
ok(CC.rule_of(PROFILE, "Phone rule") == {"uk roles": UKN, "all other roles": HOME}, "the Phone rule block is read on its own")
ok(CC.rule_of(PROFILE, "Location rule") == {"uk roles": "Leeds, United Kingdom", "all other roles": "Lahore, Pakistan"},
   "the Location rule is not mixed up with the Phone rule")

with tempfile.TemporaryDirectory() as d:
    d = pathlib.Path(d)
    (d / "profile.md").write_text(PROFILE)
    pack = d / "pack"; pack.mkdir()
    cv = d / "cv.tex"; cv.write_text("% Market: UK\n\\begin{document}MSc Data Science, Merit\\end{document}\n")
    a, l = pack / "answers.md", pack / "cover_letter.md"
    a.write_text(f"| Phone | {UKN} |\n| Highest education | MSc Data Science, Merit |\n"); l.write_text("Dear Team,\n\nI finished my MSc with Merit.\n")
    r = {c: o for c, o, _ in PK.grade_phone_check([cv, a, l], PK.market_of(cv, ""), PK.profile_text(cv, pack))}
    ok(all(r.values()) and len(r) == 5, "a UK pack with the UK number and Merit passes")
    a.write_text(f"| Phone | {HOME} |\n")
    r = {c: o for c, o, _ in PK.grade_phone_check([cv, a, l], "UK", PK.profile_text(cv, pack))}
    ok(r.get(f"phone for UK: answers.md has no {HOME}") is False, "a UK pack's answers.md with the other number fails")
    a.write_text(f"| Phone | {UKN} |\n")
    r = {c: o for c, o, _ in PK.grade_phone_check([a], "UAE", PK.profile_text(cv, pack))}
    ok(r.get(f"phone for UAE: answers.md has no {UKN}") is False, "a non-UK pack with the UK number fails")
    l.write_text("Dear Team,\n\nI completed my MSc with Distinction.\n")
    r = {c: o for c, o, _ in PK.grade_phone_check([l], "UK", PK.profile_text(cv, pack))}
    ok(r.get('MSc grade Merit: cover_letter.md has no "Distinction"') is False, '"Distinction" in a cover letter fails the pack check')

    if not shutil.which("pdflatex"):
        print("SKIP check_cv.py phone check: pdflatex not installed")
    else:
        src = (R / "test/check_ats.py").read_text()
        PRE = src.split('PRE = r"""', 1)[1].split('"""', 1)[0]
        BODY = src.split('BODY = r"""', 1)[1].split('"""', 1)[0].replace(" \\textendash{} ", " - ")
        def cvf(name, market, phone, grade="Merit"):
            f = d / name
            body = BODY.replace("+44 7700 900123", phone).replace("\\section{Education}", "\\section{Education}\nMSc Data Science, " + grade + "\n", 1)
            if market != "UK":
                body = body.replace("Leeds, United Kingdom", "Lahore, Pakistan")
            f.write_text(f"% Market: {market}\n" + PRE + body)
            return subprocess.run([sys.executable, str(SK / "check_cv.py"), f.name], cwd=d, capture_output=True, text=True).stdout
        out = cvf("uk_ok.tex", "UK", UKN)
        ok(f"PASS phone for UK: {UKN}" in out, "check_cv.py: a UK CV with the UK number passes the phone check")
        out = cvf("uk_bad.tex", "UK", HOME)
        ok(f"FAIL phone for UK: {UKN}" in out, "check_cv.py: a UK CV that still has the other number fails")
        out = cvf("ae_bad.tex", "UAE", UKN)
        ok(f"FAIL phone for UAE: {HOME}" in out, "check_cv.py: a non-UK CV with the UK number fails")
        out = cvf("ae_ok.tex", "UAE", HOME)
        ok(f"PASS phone for UAE: {HOME}" in out, "check_cv.py: a non-UK CV with the other number passes")
        out = cvf("grade.tex", "UK", UKN, "Distinction")
        ok('FAIL MSc grade Merit (no "Distinction"' in out, 'check_cv.py: "Distinction" on a CV fails')
print(f"\n{fails} FAILED" if fails else "\nALL PASSED")
sys.exit(1 if fails else 0)
