"""Checks tailor-cv's check_cv.py symbol and text read-back (27 Nov 2026) on a made-up CV.

A CV with EUR, GBP, USD, AED and PKR figures and an accented letter, built with the template's UTF-8 lines, must come back
from the PDF exactly. The same CV with the old OT1 font and a raw euro sign must fail: it still compiles, but the euro
does not come back from the PDF, and check_cv.py exits 1. An OT1 build of an accented letter (a loose accent, as "T¨urkiye") must be caught too.
Needs pdflatex and macOS (or pdftotext / PyMuPDF). Usage: python3 test/check_cv_symbols.py
"""
import os, importlib.util, pathlib, shutil, subprocess, sys, tempfile

R = pathlib.Path(__file__).resolve().parent.parent
CHECK = R / ".claude/skills/tailor-cv/check_cv.py"
spec = importlib.util.spec_from_file_location("check_cv", CHECK)
cc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cc)

UTF8 = "\\pdfinterwordspaceon\n\\usepackage[T1]{fontenc}\n\\usepackage[utf8]{inputenc}\n\\usepackage{lmodern}\n\\usepackage{textcomp}\n"
BODY = r"""\begin{document}
\begin{center}{\Huge \scshape Sam Example}\end{center}
\section{Summary}
Analyst in Türkiye and Dubai.
\section{Professional Experience}
\begin{itemize}
\resumeItem{Grew pipeline by \textbf{\texteuro{}40k} in the Netherlands, 25\% faster}
\resumeItem{Saved \pounds{}12k and \$30k a year \textendash{} with AED 110k and PKR 8.4M in new deals}
\end{itemize}
\end{document}
"""

def tex(pre_extra, body=BODY):
    return ("\\documentclass[letterpaper,11pt]{article}\n" + pre_extra
            + "\\input{glyphtounicode}\n\\pdfgentounicode=1\n\\newcommand{\\resumeItem}[1]{\\item\\small{#1}}\n" + body)

def build(src, d, name="cv.tex"):
    f = pathlib.Path(d) / name
    f.write_text(src)
    r = None
    for _ in range(2):
        r = subprocess.run(["pdflatex", "-interaction=nonstopmode", "-halt-on-error", name], cwd=d, capture_output=True)
    pdf = f.with_suffix(".pdf")
    return pdf if r.returncode == 0 and pdf.exists() else None

fails = 0
def ok(cond, msg):
    global fails
    print(("PASS " if cond else "FAIL ") + msg)
    if not cond: fails += 1

if not shutil.which("pdflatex"):
    print("SKIP pdflatex not installed"); sys.exit(0)

with tempfile.TemporaryDirectory() as d:
    good = tex(UTF8)
    pdf = build(good, d)
    ok(pdf is not None, "UTF-8 CV with EUR, GBP, USD, AED, PKR and Türkiye compiles")
    text = cc.pdf_text(pdf) if pdf else None
    diff, bad = cc.symbol_check(good.split("\\begin{document}", 1)[1], text or "")
    ok(text is not None and not diff and not bad, f"UTF-8 CV: every symbol and accented letter reads back exactly (diff {diff}, bad {bad})")
    ok(text is not None and "€" in text and "£" in text and "AED" in text and "PKR" in text and "Türkiye" in text, "UTF-8 CV: €, £, AED, PKR and Türkiye are in the PDF text")

with tempfile.TemporaryDirectory() as d:
    broken = tex("", BODY.replace("\\texteuro{}", "€"))   # old template: OT1 font, no encoding lines, a raw euro sign
    f = pathlib.Path(d) / "Broken_Role_2026-11-27.tex"
    f.write_text(broken)
    r = subprocess.run([sys.executable, str(CHECK), str(f)], capture_output=True, text=True)
    sym = next((l for l in r.stdout.splitlines() if "symbols read back" in l), "")
    ok(r.returncode == 1 and "RESULT: FAIL" in r.stdout and "FAIL UTF-8" in r.stdout and sym.startswith("FAIL") and "'€', 1, 0" in sym,
       "OT1 CV with a raw €: it compiles, but check_cv.py fails the encoding lines and the € read-back, and exits 1" + ("" if sym else " " + r.stdout[-1500:]))

with tempfile.TemporaryDirectory() as d:
    ot1 = tex("", BODY.replace("Türkiye", 'T\\"urkiye').replace("\\texteuro{}", "\\$"))   # OT1 build that compiles
    pdf = build(ot1, d)
    text = cc.pdf_text(pdf) if pdf else None
    diff, bad = cc.symbol_check(BODY.split("\\begin{document}", 1)[1].replace("\\texteuro{}", "\\$"), text or "")
    ok(text is not None and (bad or diff), f"OT1 accented letter: caught as a loose accent or a missing letter (bad {bad}, diff {diff})")

# the "% PDF:" comment names the company ("Visa"); comment lines are not CV text, so the visa check passes
with tempfile.TemporaryDirectory() as d:
    f = pathlib.Path(d) / "Visa_Role_2026-11-27.tex"
    f.write_text(tex("") + "\n% PDF: Someone_Visa_2026.pdf\n")
    r = subprocess.run([sys.executable, str(CHECK), str(f)], capture_output=True, text=True)
    vl = next((l for l in r.stdout.splitlines() if "no visa/sponsor mention" in l), "")
    ok(vl.startswith("PASS"), "a company named Visa in the % PDF comment line: the visa check passes (" + vl.strip()[:80] + ")")

# page fill outside macOS. sips first, else PyMuPDF, else pdftoppm, one ink rule; CHECK_CV_FILL forces a path
ok(cc._ppm(b"P6\n# c\n2 1\n255\n" + bytes([255,255,255, 0,0,0]))[:3] == (2, 1, 3), "PPM header with a comment is read")
ok(cc._ppm(b"P5\n3 2\n255\n" + bytes(6))[:3] == (3, 2, 1), "PGM header is read")
ok(cc._ink_fill([(0, [(0,0,0,255)]), (4, [(139,139,139,255)]), (9, [(140,140,140,255)])], 10) == 50.0,
   "ink rule: darkest channel under 140 is ink, 140 is not (fill 50%)")
ok(cc._ink_fill([(9, [(0,0,0,50)])], 10) == 0.0, "ink rule: a see-through pixel is not ink")
with tempfile.TemporaryDirectory() as d:
    pdf = build(tex(UTF8), d)
    got = {k: f(pdf) for k, f in cc.FILL_PATHS.items()} if pdf else {}
    have = {k: v for k, v in got.items() if v is not None}
    print("     fill by path:", {k: (None if v is None else round(v, 2)) for k, v in got.items()})
    ok(len(have) >= 1 and all(0 < v <= 100 for v in have.values()), f"page fill measured by {sorted(have)}")
    ok(not have or max(have.values()) - min(have.values()) <= 0.5, "every available path gives the same fill (within 0.5%)")
    if shutil.which("sips"):
        ok(cc.fill_of(pdf) == got["sips"], "on macOS fill_of uses sips (same result as before)")
    os.environ["CHECK_CV_FILL"] = "none"
    ok(cc.fill_of(pdf) is None, "no render path: fill not measured")
    del os.environ["CHECK_CV_FILL"]

# date ranges use a plain " - "; \textendash{}, an en dash or "--" in a date range fails; number ranges are fine
def dash_line(dates):
    body = "\\begin{document}\n\\section{Professional Experience}\n" + "".join(
        "\\resumeSubheading{Analyst}{" + x + "}{Made Up Ltd}{Leeds, UK}\n\\resumeItemListStart\n\\resumeItem{Cut costs by 75\\textendash80\\%}\n\\resumeItemListEnd\n" for x in dates) + "\\section{Skills}\n\\end{document}\n"
    with tempfile.TemporaryDirectory() as d:
        f = pathlib.Path(d) / "Dash_Role_2026-12-06.tex"
        f.write_text(tex("").split("\\begin{document}")[0] + body)
        r = subprocess.run([sys.executable, str(CHECK), str(f)], capture_output=True, text=True)
        return next((l for l in r.stdout.splitlines() if "date ranges use a plain" in l), "")
l = dash_line(["Jul 2023 - Apr 2025", "Oct 2026 - Present"])
ok(l.startswith("PASS"), "plain ' - ' date ranges pass; a 75\\textendash80% number range is not a date (" + l.strip()[:70] + ")")
for bad in ["Jul 2023 \\textendash{} Apr 2025", "Jul 2023 \u2013 Apr 2025", "Oct 2026 -- Present", "Jul 2023-Apr 2025"]:
    l = dash_line([bad, "Oct 2026 - Present"])
    ok(l.startswith("FAIL"), f"date range {bad!r} fails the plain-hyphen rule (" + l.strip()[:70] + ")")

r = subprocess.run([sys.executable, str(CHECK), "/nonexistent/cv.tex"], capture_output=True, text=True)
ok(r.returncode == 1, "a missing file: check_cv.py exits 1")
print(f"\n{fails} FAILED" if fails else "\nALL PASSED")
sys.exit(1 if fails else 0)
