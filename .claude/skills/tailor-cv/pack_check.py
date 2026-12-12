#!/usr/bin/env python3
"""Pack check (6 Dec 2026): one pack folder before it is handed over.

Usage: python3 pack_check.py <pack folder> --cv <cv.tex> [--title "<job title>"] [--market <market>] [--site <site.txt>] [--fix-counts] [--json]

Checks:
  answers.md   four sections: Why this company, Why this role, About you, Project example. Each has its text, a
               "Characters: N" line, a "### 300-character version" with its own "Characters: N" line (300 or fewer),
               and stays under any "Form limit: N" line in the section. Counts are made here, in code; --fix-counts writes them.
  cover_letter.md   in every pack, 250 words or fewer (headings and the sign-off line not counted).
  echo         echo_check.py on the CV, answers.md, cover_letter.md and outreach.md (section 9 of SKILL.md).
  personal     every finished note in outreach.md (a "Hi <Name>," message with no [placeholders]) opens with something about
               this person or this role: with the names, the company, the role title and the contact's title taken out, the
               opening sentence must keep a word beyond the template's own (outreach rule 11, "personal every time").
  grade        no "Distinction" in the CV, answers.md or cover_letter.md: the MSc grade is Merit (11 Dec 2026). Packs are built
               only for roles not yet applied to; packs of applied roles are records and are not re-checked.
  phone        answers.md and cover_letter.md carry only the market's phone from profile.md's "Phone rule": a UK pack never the
               other number, any other pack never the UK number (11 Dec 2026). The market is the CV's "% Market:" line or --market.
  PDF text     the CV's PDF (its "% PDF:" line) read back: exactly one page; every date range uses a plain hyphen; the name,
               phone and email (and a LinkedIn line, if the header has one) each come out whole on one line; the section
               order is Summary, [Projects], Professional Experience, [Projects], Skills, Education; no unmapped character.
The last line is "PACK RESULT: PASS" or "PACK RESULT: FAIL (n)"; exit code 0 or 1.
"""
import importlib.util, json, pathlib, re, shutil, subprocess, sys

HERE = pathlib.Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("echo_check", HERE / "echo_check.py")
ec = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ec)
cc = ec.cc

SECTIONS = ["Why this company", "Why this role", "About you", "Project example"]
SHORT_MAX = 300
LETTER_MAX = 250
MON = r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?"
DATE_RANGE = re.compile(rf"((?:{MON}\s+)?\d{{4}})\s*([-\u2010\u2011\u2012\u2013\u2014\u2015\u2212])\s*((?:{MON}\s+)?\d{{4}}|Present)")
UNMAPPED = re.compile(r"[\ufffd\u00bf\ue000-\uf8ff\x00-\x08\x0b\x0c\x0e-\x1f]")


# ---------------------------------------------------------------- outreach.md: personal every time (rule 11)
GENERIC = set("""i i've ive ve i'm im m am applied apply applying for the a an role roles position job post posting opening at and so saw see
seen you you're youre re are there here in on of to with your caught my eye hi hello as team company came across noticed notice
interested interest writing reach reaching out about just hope well this that it it's its is was glad keen excited would like
love see noticed recently currently work works working who from by also very really great""".split())


def _words(t):
    return re.findall(r"[a-z0-9][a-z0-9'+&.-]*[a-z0-9]|[a-z0-9]", t.lower().replace("’", "'"))


def personal_check(path):
    """Each finished note's opening sentence, with names, company, role and the contact's title removed, must keep a word
    beyond the template's own. Returns [(check, ok, detail)]."""
    if not path.exists():
        return []
    text = path.read_text(encoding="utf-8", errors="replace")
    head = re.search(r"^#\s*Outreach:\s*(.+?)\s+-\s+(.+)$", text, re.M)
    company, role = (head.group(1), head.group(2)) if head else ("", "")
    remove = set(_words(company)) | set(_words(role))
    for c in re.finditer(r"^##+\s*Contact[^\n]*\n+(.+)$", text, re.M):   # "Name, Title @ Company (kind, template n)"
        remove |= set(_words(re.sub(r"\(.*?\)", " ", c.group(1)).split("http")[0]))
    out, seen = [], set()
    for m in re.finditer(r"^Hi ([^,\n]{1,60}),\s*(.+)$", text, re.M):
        name, rest = m.group(1), m.group(2)
        if "[" in name or "[" in rest:
            continue   # a template still to fill (alumni)
        opening = re.split(r"(?<=[.!?])\s+", rest.strip())[0]
        if opening in seen:
            continue
        seen.add(opening)
        left = [w for w in _words(opening) if w not in GENERIC and w not in remove and w not in set(_words(name))]
        out.append((f"personal opening: Hi {name}", bool(left),
                    f"\"{opening}\" would read the same with another name or company in it: rewrite it with something about this person or this role (rule 11)"))
    return out


# ---------------------------------------------------------------- answers.md
def section_of(text, head):
    m = re.search(rf"^##\s+{re.escape(head)}\s*$(.*?)(?=^##\s|\Z)", text, re.M | re.S | re.I)
    return m.group(1) if m else None


def body_of(block):
    """The answer text of a block: lines that are not counts, limits, headings or notes."""
    keep = [l for l in block.strip().splitlines() if l.strip() and not re.match(r"\s*(Characters:|Form limit:|#|>|<!--)", l)]
    return "\n".join(keep).strip()


def answers_check(path, fix=False):
    out = []
    if not path.exists():
        return [("answers.md exists", False, "missing")], None
    text = path.read_text(encoding="utf-8")
    new = text
    for head in SECTIONS:
        sec = section_of(text, head)
        if sec is None:
            out.append((f"answers.md: '{head}' section", False, "missing"))
            continue
        parts = re.split(r"^###\s+300-character version\s*$", sec, maxsplit=1, flags=re.M)
        main, short = (parts[0], parts[1]) if len(parts) == 2 else (sec, None)
        lim = re.search(r"Form limit:\s*(\d+)", sec)
        lim = int(lim.group(1)) if lim else None
        mb = body_of(main)
        n_main = len(mb)
        out.append((f"answers.md: '{head}' has text ({n_main} characters)", n_main > 0, ""))
        if lim:
            out.append((f"answers.md: '{head}' within the form limit ({n_main} of {lim})", n_main <= lim, ""))
        if short is None:
            out.append((f"answers.md: '{head}' has a 300-character version", False, "missing"))
        else:
            sb = body_of(short)
            out.append((f"answers.md: '{head}' 300-character version ({len(sb)} characters)", 0 < len(sb) <= SHORT_MAX, ""))
            if lim:
                out.append((f"answers.md: '{head}' short version within the form limit", len(sb) <= lim, ""))
        # stated counts must equal the real ones
        stated = [int(x) for x in re.findall(r"^Characters:\s*(\d+)", sec, re.M)]
        real = [n_main] + ([len(body_of(short))] if short is not None else [])
        if fix:
            new_sec = main.rstrip("\n")
            new_sec = re.sub(r"\n?Characters:\s*\d+\s*$", "", new_sec, flags=re.M).rstrip("\n") + f"\nCharacters: {n_main}\n"
            if short is not None:
                s2 = re.sub(r"\n?Characters:\s*\d+\s*$", "", short, flags=re.M).rstrip("\n")
                new_sec += "\n### 300-character version\n" + s2.lstrip("\n") + f"\nCharacters: {len(body_of(short))}\n"
            new = new.replace(sec, "\n" + new_sec.lstrip("\n") + "\n", 1)
        else:
            out.append((f"answers.md: '{head}' character counts written and right (stated {stated}, counted {real})", stated == real, ""))
    if fix and new != text:
        path.write_text(new, encoding="utf-8")
    return out, text


# ---------------------------------------------------------------- cover letter
def letter_words(text):
    lines = [l for l in text.splitlines() if l.strip() and not l.lstrip().startswith(("#", ">", "<!--", "Words:"))]
    if lines and re.match(r"^(Best|Kind regards|Regards|Yours sincerely|Yours faithfully|Many thanks|Thanks),?\s*$", lines[-2] if len(lines) > 1 else ""):
        lines = lines[:-2]
    return len(re.findall(r"[A-Za-z0-9£€$%][A-Za-z0-9£€$%'’.,&/-]*", " ".join(lines)))


def letter_check(path):
    if not path.exists():
        return [("cover_letter.md exists (every pack has one)", False, "missing")]
    n = letter_words(path.read_text(encoding="utf-8"))
    return [(f"cover_letter.md: {n} words (at most {LETTER_MAX})", 0 < n <= LETTER_MAX, "")]


# ---------------------------------------------------------------- PDF text layer
def pdf_pages(pdf):
    if shutil.which("pdfinfo"):
        r = subprocess.run(["pdfinfo", str(pdf)], capture_output=True, text=True)
        m = re.search(r"^Pages:\s+(\d+)", r.stdout, re.M)
        if m:
            return int(m.group(1))
    try:
        import fitz
        return len(fitz.open(str(pdf)))
    except Exception:
        pass
    if shutil.which("swiftc"):   # macOS PDFKit, compiled once (as check_cv.py does for the text)
        cache = pathlib.Path.home() / "Library" / "Caches" / "tailor-cv"
        tool = cache / "pdfpages"
        if not tool.exists():
            cache.mkdir(parents=True, exist_ok=True)
            (cache / "pdfpages.swift").write_text('import Foundation\nimport PDFKit\nguard let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])) else { exit(1) }\nprint(doc.pageCount)\n')
            subprocess.run(["swiftc", "-O", str(cache / "pdfpages.swift"), "-o", str(tool)], capture_output=True)
        if tool.exists():
            r = subprocess.run([str(tool), str(pdf)], capture_output=True, text=True)
            if r.returncode == 0 and r.stdout.strip().isdigit():
                return int(r.stdout.strip())
    raw = pathlib.Path(pdf).read_bytes()
    return len(re.findall(rb"/Type\s*/Page(?!s)", raw)) or None


def header_of(tex):
    t = tex.split("\\begin{document}", 1)[-1]
    head = t.split("\\end{center}", 1)[0]
    name = re.search(r"\\scshape\s+([^}]+)\}", head)
    small = re.search(r"\\small\s+(.+)", head)
    items = [re.sub(r"\\[a-zA-Z]+\{[^}]*\}|[{}\\]", " ", x).strip() for x in re.split(r"\\hspace\{[^}]*\}|\\quad\b|\\qquad\b", small.group(1))] if small else []
    items = [re.sub(r"\s+", " ", x) for x in items if x]
    phone = next((x for x in items if re.search(r"\d{3}", x) and "@" not in x), "")
    email = next((x for x in items if "@" in x), "")
    li = next((x for x in items if "linkedin" in x.lower()), "")
    return {"name": name.group(1).strip() if name else "", "phone": phone, "email": email, "linkedin": li}


def pdf_of(tex_path):
    t = tex_path.read_text(encoding="utf-8")
    m = re.search(r"^% PDF:\s*(.+?)\s*$", t, re.M)
    if m:
        p = tex_path.parent / m.group(1)
        if p.exists():
            return p
    p = tex_path.with_suffix(".pdf")
    return p if p.exists() else None


def pdf_text_check(pdf, tex):
    """Item 8: the PDF's text layer after the build."""
    out = []
    text = cc.pdf_text(pdf)
    if text is None:
        return [("PDF text readable", False, "no extractor (pdftotext, PyMuPDF or macOS PDFKit)")]
    pages = pdf_pages(pdf)
    out.append((f"PDF: exactly one page ({pages})", pages == 1, ""))
    bad = [m.group(0) for m in DATE_RANGE.finditer(text) if m.group(2) != "-"]
    out.append((f"PDF: date ranges use a plain hyphen (non-ASCII dash in {bad[:4]})" if bad else "PDF: date ranges use a plain hyphen", not bad, ""))
    lines = [re.sub(r"\s+", " ", l).strip() for l in text.splitlines()]
    h = header_of(tex)
    for key in ("name", "phone", "email", "linkedin"):
        v = h.get(key)
        if not v:
            if key != "linkedin":
                out.append((f"PDF: {key} in the .tex header", False, "not found in the .tex"))
            continue
        want = re.sub(r"\s+", " ", v).strip()
        top = lines[:6]
        found = any(want.lower() in l.lower() for l in top) or (key == "phone" and any(re.sub(r"\D", "", want) in re.sub(r"\D", "", l) for l in top))
        out.append((f"PDF: {key} on one line at the top", found, "" if found else f"'{want}' missing or split"))
    heads = []
    for name, rx in (("Summary", r"^summary$"), ("Professional Experience", r"^(professional )?experience$"), ("Projects", r"^projects?( & certifications)?$"),
                     ("Skills", r"^(technical )?skills$"), ("Education", r"^education$")):
        i = next((n for n, l in enumerate(lines) if re.match(rx, l, re.I)), None)
        if i is not None:
            heads.append((i, name))
    order = [n for _, n in sorted(heads)]
    # Projects may sit anywhere between Summary and Skills (the approved masters of 3 Dec 2026 put it before the experience)
    proj_ok = "Projects" not in order or order.index("Summary") < order.index("Projects") < order.index("Skills") if "Summary" in order and "Skills" in order else "Projects" not in order
    ok = proj_ok and [x for x in order if x != "Projects"] == ["Summary", "Professional Experience", "Skills", "Education"]
    out.append((f"PDF: section order {order}", ok, ""))
    um = sorted(set(UNMAPPED.findall(text)))
    out.append((f"PDF: no unmapped characters ({[hex(ord(c)) for c in um]})" if um else "PDF: no unmapped characters", not um, ""))
    return out


# ---------------------------------------------------------------- main
# ---------------------------------------------------------------- 11 Dec 2026: MSc grade and phone by market
def profile_text(*starts):
    for s in starts:
        if not s:
            continue
        for d in [s.resolve()] + list(s.resolve().parents)[:5]:
            for f in (d / "profile.md", d / "cv" / "profile.md"):
                if f.exists():
                    return f.read_text(encoding="utf-8")
    return ""


def market_of(cv, market):
    if market:
        return market
    if cv and cv.exists():
        m = re.search(r"^%\s*Market:\s*(.+?)\s*$", cv.read_text(encoding="utf-8"), re.M | re.I)
        return m.group(1) if m else ""
    return ""


def grade_phone_check(files, market, prof):
    out = []
    for f in files:
        txt = f.read_text(encoding="utf-8", errors="replace")
        if f.suffix == ".tex":
            txt = "\n".join(l for l in txt.splitlines() if not l.lstrip().startswith("%"))
        hits = re.findall(r"[^\n]{0,40}\bdistinction\b[^\n]{0,20}", txt, re.I)
        out.append((f'MSc grade Merit: {f.name} has no "Distinction"', not hits, "; ".join(h.strip() for h in hits[:3])))
    ph = cc.rule_of(prof, "Phone rule") if prof else {}
    if market and ph:
        uk = market.strip().lower() in ("uk", "united kingdom", "gb", "great britain", "england")
        bad = ph.get("all other roles" if uk else "uk roles", "")
        dig = lambda x: re.sub(r"\D", "", x)
        for f in files:
            if f.suffix == ".tex" or not bad:
                continue
            found = dig(bad) in dig(f.read_text(encoding="utf-8", errors="replace"))
            out.append((f"phone for {market}: {f.name} has no {bad}", not found, f"write {ph.get('uk roles' if uk else 'all other roles', '')}"))
    return out


def main(argv):
    pack, cv, title, sites, fix, as_json, market = None, None, "", [], False, False, ""
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--cv": cv = pathlib.Path(argv[i + 1]); i += 2; continue
        if a == "--title": title = argv[i + 1]; i += 2; continue
        if a == "--site": sites.append(argv[i + 1]); i += 2; continue
        if a == "--market": market = argv[i + 1]; i += 2; continue
        if a == "--fix-counts": fix = True; i += 1; continue
        if a == "--json": as_json = True; i += 1; continue
        pack = pathlib.Path(a); i += 1
    if not pack:
        print(__doc__)
        return 2
    results = []
    if fix:
        answers_check(pack / "answers.md", fix=True)
    r, _ = answers_check(pack / "answers.md")
    results += r
    results += letter_check(pack / "cover_letter.md")
    results += personal_check(pack / "outreach.md")
    gp = [f for f in (cv, pack / "answers.md", pack / "cover_letter.md") if f and f.exists()]
    results += grade_phone_check(gp, market_of(cv, market), profile_text(cv, pack))
    jd = pack / "job_description.txt"
    files = [f for f in (pack / "answers.md", pack / "cover_letter.md", pack / "outreach.md") if f.exists()]
    if cv:
        files.insert(0, cv)
    if jd.exists():
        jtext = jd.read_text(encoding="utf-8", errors="replace")
        src = ec.ngrams(ec.words(jtext))
        for s in sites:
            src |= ec.ngrams(ec.words(pathlib.Path(s).read_text(encoding="utf-8", errors="replace")))
        for f in files:
            e = ec.check_file(f, jtext, src, title)
            detail = "; ".join([f"\"{o['text']}\"" for o in e["overlaps"] if not o["allowed"]] + [f"style \"{s['word']}\"" for s in e["style"]]
                               + [f"write {t['tool']} (found {t['written']})" for t in e["tool_forms"]])
            results.append((f"echo: {f.name}", e["fails"] == 0, detail))
    else:
        results.append(("job_description.txt in the pack", False, "missing: the echo check needs it"))
    if cv:
        pdf = pdf_of(cv)
        if not pdf:
            results.append(("CV PDF built (the .tex's % PDF: line)", False, "no PDF: run check_cv.py first"))
        else:
            results += pdf_text_check(pdf, cv.read_text(encoding="utf-8"))
    fails = [r for r in results if not r[1]]
    if as_json:
        print(json.dumps([{"check": c, "ok": o, "detail": d} for c, o, d in results], indent=1))
    else:
        for c, o, d in results:
            print(("PASS " if o else "FAIL ") + c + (f": {d}" if d and not o else ""))
    print("PACK RESULT: PASS" if not fails else f"PACK RESULT: FAIL ({len(fails)})")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
