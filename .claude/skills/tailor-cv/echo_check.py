#!/usr/bin/env python3
"""Echo check (6 Dec 2026): a CV, cover letter, answers file or note must not echo the posting.

Usage: python3 echo_check.py <job_description.txt> <file> [<file> ...] [--title "<job title>"] [--site <company_site.txt>] [--json]

Files may be .tex, .pdf, .md or .txt. For each file it prints:
  - every run of 5 or more words in a row that also appears in the posting (or the company's site text, --site), and whether
    it is allowed: a run is allowed only when it is the job title, tool names or qualification names (with small joining words);
  - (b) the posting's style words copied ("fast-paced", "passionate", slogans, values phrases);
  - (a) a tool the posting names, written another way ("Hubspot" where the posting writes "HubSpot").
Whether a tool is supported by the masters or the answer bank is checked by the tailoring and the second reader, not here.

The last line is "ECHO RESULT: PASS" or "ECHO RESULT: FAIL (n)"; exit code 0 or 1.
"""
import importlib.util, json, pathlib, re, sys

HERE = pathlib.Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("ats_check", HERE / "ats_check.py")
ac = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ac)
cc = ac.cc

N = 5
STOP = set("""a an the and or of in on at to for with by from as into over per via is are be was were this that these those our your their
its it we you they i my me us using use used including such e.g. etc""".split())
STYLE = ["fast-paced", "fast paced", "passionate", "passion for", "rockstar", "rock star", "ninja", "guru", "world-class", "world class",
         "best-in-class", "best in class", "cutting-edge", "cutting edge", "game-changer", "game changer", "game-changing", "thrive", "thrives",
         "thriving", "hit the ground running", "wear many hats", "move fast", "bias for action", "obsessed", "customer-obsessed", "dynamic environment",
         "dynamic team", "high-growth", "hyper-growth", "hypergrowth", "self-starter", "go-getter", "can-do", "synergy", "synergies", "disrupt",
         "disruptive", "revolutionise", "revolutionize", "best-in-breed", "next-generation", "unicorn", "superstar", "work hard play hard",
         "make an impact", "change the world", "relentless", "hungry", "growth mindset", "ownership mindset", "data-obsessed", "like-minded"]
TOOLS = sorted({t.strip() for t in ac.HARD.replace("\n", "").split("|") if t.strip()}, key=len, reverse=True)
CERTS = sorted({t.strip() for t in ac.CERTS.replace("\n", "").split("|") if t.strip()}, key=len, reverse=True)
FIXED = re.compile(r"\bhave the right to work in the uk\b|\bright to work in the uk\b")   # the UK CV sentence (profile rule)
QUAL_WORDS = re.compile(r"\b(?:bachelor'?s?|master'?s?|degree|bsc|ba|msc|mba|phd|diploma|certificate|certification|certified|chartered|cima|acca|aca|cfa)\b")


def words(text):
    t = text.lower().replace("\u2019", "'").replace("\u2018", "'").replace("\u2013", "-").replace("\u2014", "-")
    return re.findall(r"[a-z0-9]+(?:[+#&'/.-][a-z0-9]+)*[+#]*", t)


def tex_text(t):
    t = t.split("\\begin{document}", 1)[-1].split("\\end{document}", 1)[0]
    t = re.sub(r"(?<!\\)%.*", "", t)
    t = t.replace("\\textendash{}", "-").replace("\\&", "&").replace("\\%", "%").replace("\\$", "$").replace("\\\\", " ")
    t = re.sub(r"\\(?:vspace|hspace)\*?\{[^}]*\}", " ", t)
    t = re.sub(r"\\[a-zA-Z]+\*?(?:\[[^\]]*\])?", " ", t)
    return re.sub(r"[{}]", " ", t)


SEND_HEAD = re.compile(r"why this|why do you|about you|about me|tell us|project|cover letter|motivation|note|message|e-?mail|inmail|follow-up|summary", re.I)
KEEP_OUT_HEAD = re.compile(r"check before|ats\b|salary|standard|personal details|equal opportunit|contact|second reader|must-haves|claims", re.I)


def md_text(t):
    """In a file with ## headings only the sections that are sent (answers, cover letter, notes, messages) are checked; notes for
    The user (check before applying, ATS, salary, standard answers, tables) quote the posting on purpose."""
    heads = [l for l in t.splitlines() if re.match(r"#{2,3}\s", l)]
    use_all = not any(SEND_HEAD.search(h) and not KEEP_OUT_HEAD.search(h) for h in heads)
    keep, on = [], use_all
    for line in t.splitlines():
        s = line.strip()
        if re.match(r"#{2,3}\s", s):
            on = use_all or bool(SEND_HEAD.search(s) and not KEEP_OUT_HEAD.search(s))
            continue
        if not on or s.startswith(">") or s.startswith("|") or s.startswith("<!--") or re.search(r"ASK|ATS score|^missing:", s):
            continue
        keep.append(re.sub(r"https?://\S+", " ", line))
    return "\n".join(keep)


def file_text(path):
    p = pathlib.Path(path)
    if p.suffix.lower() == ".pdf":
        return cc.pdf_text(p) or ""
    raw = p.read_text(encoding="utf-8", errors="replace")
    if p.suffix.lower() == ".tex":
        return tex_text(raw)
    return md_text(raw)


def ngrams(ws, n=N):
    return {tuple(ws[i:i + n]) for i in range(len(ws) - n + 1)}


def spans(doc_ws, src):
    hits = [i for i in range(len(doc_ws) - N + 1) if tuple(doc_ws[i:i + N]) in src]
    out, start, end = [], None, None
    for i in hits:
        if start is not None and i <= end:
            end = i + N
        else:
            if start is not None:
                out.append((start, end))
            start, end = i, i + N
    if start is not None:
        out.append((start, end))
    return out


def allowed(span_text, title):
    """A run is allowed when nothing is left after taking out the job title, tool names, qualification names and joining words."""
    s = " " + " ".join(words(span_text)) + " "
    tw = " ".join(words(ac.cc.clean_title(title) if title else ""))
    kinds = []
    if tw and (" " + tw + " ") in s:
        s = s.replace(" " + tw + " ", " ")
        kinds.append("job title")
    for t in CERTS:
        tt = " " + " ".join(words(t)) + " "
        if tt.strip() and tt in s:
            s = s.replace(tt, " ")
            kinds.append("qualification")
    for t in TOOLS:
        tt = " " + " ".join(words(t)) + " "
        while tt.strip() and tt in s:
            s = s.replace(tt, " ")
            kinds.append("tool")
    if QUAL_WORDS.search(s):
        s = QUAL_WORDS.sub(" ", s)
        kinds.append("qualification")
    if FIXED.search(s):
        s = FIXED.sub(" ", s)
        kinds.append("fixed wording")
    rest = [w for w in s.split() if w not in STOP]
    if rest and all(re.fullmatch(r"[0-9.,k]+|per|year|annum|pa|plus|bonus|base|salary|gbp|eur|usd|aed|sar|qar|£|€|\$", w) for w in rest):
        return True, sorted(set(kinds + ["pay figures"])), []
    return (not rest), sorted(set(kinds)), rest


def values_phrases(jd):
    """Short phrases listed under a values heading in the posting ("Our values: Be bold. Own it.")."""
    out = []
    m = re.search(r"(?:our values|what we value|our principles|how we work|our culture)\s*:?\s*\n?(.{0,600})", jd, re.I | re.S)
    if m:
        for piece in re.split(r"[\n.;•·|]+", m.group(1)):
            w = words(piece)
            if 2 <= len(w) <= 5:
                out.append(" ".join(w))
    return out[:12]


def tool_forms(jd):
    """Tools the posting names in a form where the spelling matters: a capital inside a word (HubSpot, BigQuery) or all capitals
    (SQL, VBA). A heading in title case ("Requirements Gathering") is not a tool's own spelling."""
    forms = {}
    special = lambda f: any(re.search(r"[a-z][A-Z]", w) for w in f.split()) or (f.isupper() and len(re.sub(r"[^A-Z]", "", f)) >= 2)
    for t in TOOLS:
        for m in re.finditer(r"(?<![A-Za-z0-9])" + re.escape(t) + r"(?![A-Za-z0-9])", jd, re.I):
            f = m.group(0)
            # a spelling followed by a capitalised word is a proper name ("ExCel London", the venue), not the tool's form.
            nxt = re.match(r"\s+([A-Z][a-z]+)", jd[m.end():])
            if nxt and nxt.group(1).lower() not in TOOLS:
                continue
            if special(f):
                forms.setdefault(t, f)
                break
    return forms


# links are not prose. The repo link's lowercase "ai" (github.com/<user>/ai-job-search-agent) is its real spelling,
# not the posting's word "AI" written wrongly, so every check skips URLs: http(s) links and bare github.com/... or linkedin.com/...
URL_RE = re.compile(r"https?://\S+|(?<![\w.])(?:www\.)?(?:github\.com|linkedin\.com)/[^\s{}]*", re.I)


def strip_urls(text):
    return URL_RE.sub(" ", text)


def check_file(path, jd, src_ngrams, title):
    text = strip_urls(file_text(path))
    ws = words(text)
    res = {"file": str(path), "overlaps": [], "style": [], "tool_forms": [], "fails": 0}
    for a, b in spans(ws, src_ngrams):
        st = " ".join(ws[a:b])
        ok, kinds, rest = allowed(st, title)
        res["overlaps"].append({"text": st, "words": b - a, "allowed": ok, "as": kinds, "left": rest})
        if not ok:
            res["fails"] += 1
    jl, tl = " " + " ".join(words(jd)) + " ", " " + " ".join(ws) + " "
    for s in STYLE + values_phrases(jd):
        k = " " + " ".join(words(s)) + " "
        if k.strip() and k in jl and k in tl and s not in [x["word"] for x in res["style"]]:
            res["style"].append({"word": s})
            res["fails"] += 1
    for t, form in tool_forms(jd).items():
        for m in re.finditer(r"(?<![A-Za-z0-9])" + re.escape(t) + r"(?![A-Za-z0-9])", text, re.I):
            g = m.group(0)
            if g != form and not (g.isupper() and len(g) > 4):
                res["tool_forms"].append({"tool": form, "written": g})
                res["fails"] += 1
                break
    return res


def main(argv):
    args, title, sites, as_json = [], "", [], False
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--title":
            title = argv[i + 1]; i += 2; continue
        if a == "--site":
            sites.append(argv[i + 1]); i += 2; continue
        if a == "--json":
            as_json = True; i += 1; continue
        args.append(a); i += 1
    if len(args) < 2:
        print(__doc__)
        return 2
    jd = pathlib.Path(args[0]).read_text(encoding="utf-8", errors="replace")
    src = ngrams(words(jd))
    for s in sites:
        src |= ngrams(words(pathlib.Path(s).read_text(encoding="utf-8", errors="replace")))
    results = [check_file(f, jd, src, title) for f in args[1:]]
    total = sum(r["fails"] for r in results)
    if as_json:
        print(json.dumps({"results": results, "fails": total}, indent=1))
    else:
        for r in results:
            print(f"== {r['file']}")
            for o in r["overlaps"]:
                tag = "ok (" + ", ".join(o["as"]) + ")" if o["allowed"] else "FAIL"
                print(f"  {tag}: {o['words']} words from the posting: \"{o['text']}\"")
            for s in r["style"]:
                print(f"  FAIL: the posting's style word copied: \"{s['word']}\"")
            for t in r["tool_forms"]:
                print(f"  FAIL: write \"{t['tool']}\" as the posting does (found \"{t['written']}\")")
            if not (r["overlaps"] or r["style"] or r["tool_forms"]):
                print("  no 5-word overlap, no style words, tool names as the posting writes them")
    print("ECHO RESULT: PASS" if not total else f"ECHO RESULT: FAIL ({total})")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
