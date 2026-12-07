#!/usr/bin/env python3
"""Weekly skill-gap report (6 Dec 2026, item 17).

Usage: python3 tools/skill_gap_report.py [--files-dir ~/.n8n-files/job-agent] [--apps private/Applications] [--days 30] [--date YYYY-MM-DD] [--out private/reports] [--own <repo>]

Reads the agent's strengths_gaps_<date>_<run>.json files of the last --days days (the gaps the scoring model named for each
role, by Pipeline ID) and the newest pipeline.json for each role's Tier, fit and Status. Writes skill_gaps_<date>.md: the top 10
missing skills with how many roles named each, the roles each held back (Tier B, held or not picked), and a rough size of the
work to close it. It never adds a skill to a CV or the answer bank: a gap is closed only by real work, then recorded by the user.
7 Dec 2026 (D9): it also counts every pack of the window (the ATS report's (c) ask and (d) gap keywords, and the answers.md
"do you have" questions still open), leaves out any skill your own files already show (the master CVs, achievements.md, the
answer bank's tools and Yes lines), merges near-duplicates (AI and machine learning), never cuts a label, and ranks by the
number of roles that asked for it, then by how many of those were Tier B or not picked.
"""
import datetime, importlib.util, json, pathlib, re, sys
from collections import defaultdict

ROOT = pathlib.Path(__file__).resolve().parent.parent
_spec = importlib.util.spec_from_file_location("ats_check", ROOT / ".claude/skills/tailor-cv/ats_check.py")
ac = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ac)
VOCAB = sorted({t.strip() for t in ac.HARD.replace("\n", "").split("|") if len(t.strip()) > 1}, key=len, reverse=True)
# rough size of the work to close a gap: small = days of practice, medium = a few weeks or a short course, large = months or a job's worth
SIZE = {"small": ["looker", "looker studio", "jira", "confluence", "asana", "notion", "visio", "lucidchart", "google sheets", "power query", "pivot tables",
                  "zapier", "make.com", "agile", "scrum", "kanban", "uat", "user stories", "google analytics", "metabase", "hubspot", "apollo"],
        "large": ["python", "machine learning", "data engineering", "databricks", "spark", "java", "javascript", "typescript", "kubernetes", "terraform",
                  "aws", "azure", "gcp", "quota", "people management", "line management", "budgeting", "p&l", "product management", "cpq", "salesforce cpq"]}
FILLER = re.compile(r"\b(experience (?:with|in|of)|knowledge of|exposure to|familiarity with|proficiency (?:in|with)|strong|advanced|hands-on|proven|"
                    r"\d+\+? years?(?: of)?|years? of|background in|understanding of|skills?|ability to|track record (?:of|in))\b", re.I)


def size_of(term):
    t = term.lower()
    for s, words in SIZE.items():
        if any(w == t or w in t for w in words):
            return s
    return "medium"


# near-duplicates counted as one skill (the label shown is the first)
MERGE = [["ai / machine learning", "ai", "machine learning", "ml", "artificial intelligence", "genai", "generative ai", "llm", "llms"],
         ["power bi", "powerbi", "power-bi"], ["a/b testing", "ab testing", "a-b testing", "experimentation"],
         ["salesforce", "salesforce crm", "sfdc"], ["sql", "sql queries", "t-sql", "postgresql", "mysql"],
         ["quota", "quota sales", "quota-carrying", "revenue quota", "sales quota"], ["budgeting", "budget ownership", "budget planning", "budgets"],
         ["stakeholder management", "stakeholders", "stakeholder engagement"], ["data quality", "data governance"]]
MERGED = {v: grp[0] for grp in MERGE for v in grp}


def canon(term):
    t = re.sub(r"\s+", " ", term.strip().lower())
    return MERGED.get(t, t)


def own_text(root):
    """The text of your own files: the master CVs, achievements.md, and the answer bank's tools section and Yes lines."""
    parts = []
    for f in sorted((root / "private/cv/masters").glob("*.tex")):
        parts.append(f.read_text(encoding="utf-8", errors="ignore"))
    for f in [root / "private/cv/achievements.md"]:
        if f.exists():
            parts.append(f.read_text(encoding="utf-8", errors="ignore"))
    ab = root / "private/Applications/answer_bank.md"
    if ab.exists():
        t = ab.read_text(encoding="utf-8", errors="ignore")
        m = re.search(r"^## 9\..*?(?=^## )", t, re.M | re.S)
        if m:
            parts.append(m.group(0))
        parts += [l for l in t.splitlines() if re.search(r":\s*Yes\b", l)]
    return re.sub(r"\\[a-zA-Z]+|[{}]", " ", "\n".join(parts)).lower()


def shown_in(term, text):
    """True when your own files already show the skill (Excel, SQL, HubSpot ...)."""
    variants = [g for g in MERGE if canon(term) == g[0]]
    words = variants[0] if variants else [term.lower()]
    return any(len(w) > 1 and re.search(r"(?<![a-z0-9])" + re.escape(w) + r"(?![a-z0-9])", text) for w in words)


def pack_asks(folder):
    """(c) ask and (d) gap keywords from a pack's ATS report, plus the open "do you have" questions in answers.md."""
    out = set()
    rep = folder / "ats_report.txt"
    if rep.exists():
        for m in re.finditer(r"^\s*\((c|d)\)\s+(.+?):\s+(?:ASK|gap)", rep.read_text(encoding="utf-8", errors="ignore"), re.M):
            out.add(m.group(2).strip())
    ans = folder / "answers.md"
    if ans.exists():
        for m in re.finditer(r"(?:do you have (?:any )?(?:experience (?:with|in) )?|have you worked in or with )([^?\n]{2,60})\?", ans.read_text(encoding="utf-8", errors="ignore"), re.I):
            out.add(m.group(1).strip())
    return out


def key_of(gap):
    g = " " + re.sub(r"[^a-z0-9+#&./ -]", " ", gap.lower()) + " "
    for v in VOCAB:
        if " " + v + " " in g:
            return canon(v)
    g = re.sub(r"\s+", " ", FILLER.sub(" ", gap)).strip(" .,-").lower()
    return canon(g or gap.lower())


def main(argv):
    opts = {"files-dir": "~/.n8n-files/job-agent", "apps": str(ROOT / "private/Applications"), "days": "30", "date": datetime.date.today().isoformat(), "out": str(ROOT / "private/reports"), "own": str(ROOT)}
    i = 0
    while i < len(argv):
        if argv[i].startswith("--") and i + 1 < len(argv):
            opts[argv[i][2:]] = argv[i + 1]; i += 2
        else:
            i += 1
    today = datetime.date.fromisoformat(opts["date"])
    since = today - datetime.timedelta(days=int(opts["days"]))
    fd = pathlib.Path(opts["files-dir"]).expanduser()
    roles = {}
    for f in sorted(fd.glob("strengths_gaps_*.json")):
        m = re.match(r"strengths_gaps_(\d{4}-\d{2}-\d{2})_", f.name)
        if not m or not (since <= datetime.date.fromisoformat(m.group(1)) <= today):
            continue
        try:
            rows = json.loads(f.read_text(encoding="utf-8")).get("rows") or {}
        except Exception:
            continue
        for pid, r in rows.items():
            roles[str(pid)] = r   # the newest scoring of a role wins
    pipe = {}
    apps = pathlib.Path(opts["apps"])
    for d in sorted([x for x in apps.glob("20*-*-*") if x.is_dir()], reverse=True):
        try:
            data = json.loads((d / "pipeline.json").read_text(encoding="utf-8"))
        except Exception:
            continue
        for r in data.get("rows", data if isinstance(data, list) else []):
            pipe.setdefault(str(r.get("id")), r)
        break
    # every pack of the window: its ATS ask and gap keywords and its open "do you have" questions, by Pipeline ID (job link)
    by_link = {}
    for pid, p in pipe.items():
        for k in ("job_link", "apply_link", "linkedin_link"):
            if p.get(k):
                by_link[str(p[k]).split("?")[0].rstrip("/")] = pid
    asks = defaultdict(set)   # role key -> skills
    packs = 0
    for d in sorted([x for x in apps.glob("20*-*-*") if x.is_dir()]):
        try:
            day = datetime.date.fromisoformat(d.name)
        except ValueError:
            continue
        if not (since <= day <= today):
            continue
        for f in sorted(x for x in d.iterdir() if x.is_dir() and (x / "answers.md").exists()):
            packs += 1
            txt = (f / "answers.md").read_text(encoding="utf-8", errors="ignore")
            link = (re.search(r"^- Job link:\s*(\S+)", txt, re.M) or [None, ""])[1].split("?")[0].rstrip("/")
            key = by_link.get(link) or f"pack:{f.name}"
            if key.startswith("pack:") and key not in roles:
                co = (re.search(r"^- Company:\s*(.+)$", txt, re.M) or [None, f.name])[1]
                ro = (re.search(r"^- Role:\s*(.+)$", txt, re.M) or [None, ""])[1]
                roles.setdefault(key, {"company": co.strip(), "role": ro.strip(), "gaps": []})
            roles.setdefault(key, {"gaps": []})
            asks[key] |= {canon(x) for x in pack_asks(f)}
    mine = own_text(pathlib.Path(opts["own"]).expanduser())   # --own: the folder holding private/cv and private/Applications (tests)
    count, held, dropped = defaultdict(int), defaultdict(list), set()
    for pid, r in roles.items():
        p = pipe.get(pid, {})
        tier, status, fit = p.get("tier") or "", p.get("status") or "", p.get("fit") or r.get("fit") or ""
        for g in {key_of(x) for x in r.get("gaps", []) if x} | asks.get(pid, set()):
            if not g or shown_in(g, mine):
                dropped.add(g)
                continue
            count[g] += 1
            held[g].append({"id": pid if not str(pid).startswith("pack:") else "-", "company": r.get("company") or p.get("company", ""), "role": r.get("role") or p.get("role", ""), "tier": tier, "fit": fit, "status": status})
    back_of = lambda g: [x for x in held[g] if str(x["tier"]) != "A" or str(x["status"]).lower() not in ("shortlisted", "applied")]
    top = sorted(count.items(), key=lambda kv: (-kv[1], -len(back_of(kv[0])), kv[0]))[:10]
    lines = [f"# Skill gaps, {opts['date']}", "",
             f"From {len(roles)} roles in the last {opts['days']} days: the scoring model's top 3 gaps per role (strengths_gaps files), and the ATS ask and gap keywords and open \"do you have\" questions of {packs} packs.",
             f"Left out because your own files already show them: {', '.join(sorted(x for x in dropped if x)) or 'none'}.",
             "A gap here is never added to a CV or the answer bank. It is closed only by real work, and then the user records it.", ""]
    if not top:
        lines += ["No gaps saved in this window yet (the agent saves them from 6 Dec 2026)."]
    else:
        lines += ["| # | Missing skill | Roles | Tier B or not picked | Rough size | Roles it held back (Tier B, or not picked) |", "|---|---|---|---|---|---|"]
        for n, (g, c) in enumerate(top, 1):
            back = back_of(g)
            shown = back or held[g]
            cell = "; ".join(f"{x['company']}{' - ' + x['role'] if x['role'] else ''} (ID {x['id']}, Tier {x['tier'] or '?'}, fit {x['fit'] or '?'}, {x['status'] or '?'})" for x in shown[:5])
            more = f" and {len(shown) - 5} more" if len(shown) > 5 else ""
            lines.append(f"| {n} | {g} | {c} | {len(back)} | {size_of(g)} | {cell}{more} |")
        lines += ["", "Rough size: small = days of practice; medium = a few weeks or a short course; large = months, or experience a job gives."]
    out = pathlib.Path(opts["out"]); out.mkdir(parents=True, exist_ok=True)
    f = out / f"skill_gaps_{opts['date']}.md"
    f.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"wrote {f} ({len(top)} gaps from {len(roles)} roles)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
