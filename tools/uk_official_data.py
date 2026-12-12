#!/usr/bin/env python3
"""UK official data for the UK job code check (12 Dec 2026). Plain Python, no model, no key (the Skills Classification API's key,
when it exists, is used only through the owner's private helper).

Usage:
  python3 tools/uk_official_data.py [--dir <files_dir>]          daily fetch: every source below that is due, saved raw under
                                                                <files_dir>/official/<source>/<YYYY-MM-DD>.<ext>, one line each in
                                                                official/manifest.json, official/status.json for the run, and a
                                                                rebuild of src/data/uk_soc.json when the appendix changed
                                                                (--if-due: only when today's fetch has not run yet; the browser
                                                                reader's 07:31 start calls it, and at the Mac's next start after sleep)
  python3 tools/uk_official_data.py --check [--dir <files_dir>]  the table: source, its own date, fetched today, changed today
  python3 tools/uk_official_data.py --build --from <folder>      build src/data/uk_soc.json, src/data/uk_ssc_tasks.json and
                                                                src/nodes/_uksoc.js from local copies (the planner's downloads)

Sources: the GOV.UK Content API (https://www.gov.uk/api/content/<path>; public_updated_at and the body's hash, never the
"Updated" line printed on a rules page or updated_at), the ONS pages and API, the Home Office data tables page. At most 10
requests a second (this makes about 12 a day). A failed fetch keeps yesterday's copy and is reported; it never stops the run.
Daily copies are kept 30 days; a copy whose hash differs from the one before it is kept for good.

Every label the agent writes from this data says "likely": the employer chooses the occupation code and the Home Office checks it.
Open Government Licence data (GOV.UK, ONS, Home Office; the UK Standard Skills Classification for Skills England).
"""
import datetime, hashlib, html, io, json, os, pathlib, re, subprocess, sys, time, urllib.error, urllib.request, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "src/data"
UA = "job-search-agent/1.0 (personal job search; reads official UK occupation data once a day)"
CONTENT = "https://www.gov.uk/api/content"
TODAY = datetime.date.today().isoformat()

# --- the codes the duties check compares (section 3b); 7 = sales occupations (major group 7) as one entry
CANDIDATES = ["2431", "2133", "2134", "2139", "2132", "2422", "2432", "2433", "2434", "2440", "3556", "3544", "3549", "3554", "3552", "3543", "3133", "4151", "7"]
# ONS minor groups kept in the reduced title index
INDEX_MINOR = "113 213 214 216 242 243 244 248 249 313 353 354 355 357 412 414 415 711 712 713 722".split()
# HC 791 (laid 10 Dec 2026), new Appendix Temporary Shortage List: certificates issued from 1 Jan 2027. Until the appendix page
# exists on GOV.UK (404 before 1 Jan 2027) the list is taken from the statement itself.
HC791 = {"link": "https://assets.publishing.service.gov.uk/media/6b1a786e03ce23c9c0f8b32b/E03741972__HC_791__-_Immigration_Rules_Changes__Web_Accessible_.pdf",
         "until": "2028-07-31", "codes": {
    "3112": "all jobs", "3113": "all jobs", "3114": "all jobs", "3116": "all jobs", "3120": "all jobs", "3133": "all jobs", "3512": "all jobs",
    "3544": "all jobs", "5211": "all jobs", "5212": "all jobs", "5213": "all jobs", "5214": "all jobs", "5221": "all jobs", "5223": "all jobs",
    "5235": "all jobs", "5241": "all jobs", "5242": "all jobs", "5249": "only overhead line workers", "5313": "all jobs", "5314": "all jobs",
    "5315": "all jobs", "5319": "only building envelope specialists or curtain wall installers", "5316": "all jobs", "5321": "all jobs",
    "5322": "all jobs", "5323": "all jobs", "5330": "all jobs", "8113": "all jobs"}}
# the build checks of 12 Dec 2026 (section 1b): a rebuild that gives other counts or moves one of these codes keeps the last good
# file and raises "UK occupation tables changed: review before use"
EXPECT_COUNTS = {"1": 91, "1a": 170, "6": 114}
EXPECT_CODES = {"2431": ("1", 50200, 35100), "2133": ("1", 54900, 38400), "3556": ("1", 55200, 38600), "2422": ("1", 45800, 33400),
                "3549": ("1a", None, None), "3554": ("1a", None, None), "3552": ("1a", None, None), "3543": ("1a", None, None), "3544": ("1a", None, None)}
EXPECT_TSL = {"3544": True, "3549": False, "3554": False, "3552": False, "3543": False}
FLOOR = 33400   # the general salary floor for a new entrant (Appendix Skilled Worker)

SOURCES = [
    {"id": "appendix_skilled_occupations", "path": "/guidance/immigration-rules/immigration-rules-appendix-skilled-occupations", "on": "rebuild"},
    {"id": "appendix_skilled_worker", "path": "/guidance/immigration-rules/immigration-rules-appendix-skilled-worker", "on": "alert"},
    {"id": "appendix_tsl", "path": "/guidance/immigration-rules/immigration-rules-appendix-temporary-shortage-list", "on": "rebuild", "expect_404_until": "2027-01-01"},
    {"id": "statements_of_changes", "path": "/government/collections/immigration-rules-statement-of-changes", "on": "statement"},
    {"id": "rules_updates", "path": "/guidance/immigration-rules/updates", "on": "statement"},
    {"id": "new_entrant_rates", "path": "/government/publications/skilled-worker-visa-eligible-salary-if-youre-under-26-studying-training-or-in-a-postdoctoral-role/skilled-worker-visa-minimum-salary-if-youre-under-26-studying-training-or-in-a-postdoctoral-role", "on": "crosscheck"},
    {"id": "guide_skilled_worker", "path": "/skilled-worker-visa", "on": "fees"},
    {"id": "guide_graduate", "path": "/graduateroute", "on": "fees"},
    {"id": "guide_sponsorship", "path": "/uk-visa-sponsorship-employers", "on": "fees"},
    {"id": "sponsor_register", "path": "/government/publications/register-of-licensed-sponsors-workers", "on": "none"},
    {"id": "ho_data_tables", "path": "/government/statistical-data-sets/immigration-system-statistics-data-tables", "on": "ho"},
    {"id": "ons_coding_index", "page": "https://www.ons.gov.uk/methodology/classificationsandstandards/standardoccupationalclassificationsoc/soc2020/soc2020volume2codingrulesandconventions", "weekly": True, "on": "ons"},
    {"id": "ons_volume1", "page": "https://www.ons.gov.uk/methodology/classificationsandstandards/standardoccupationalclassificationsoc/soc2020/soc2020volume1structureanddescriptionsofunitgroups", "weekly": True, "on": "ons"},
    {"id": "ons_ashe", "ons_api": "https://api.beta.ons.gov.uk/v1/datasets?limit=1000", "on": "ashe"},
    {"id": "ssc_files", "ssc": "/downloadable-files/", "on": "ssc"},
]


def money(s):
    m = re.search(r"£\s?([\d,]+)", s or "")
    return int(m.group(1).replace(",", "")) if m else None


def text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


# ---------- appendix tables ----------
def parse_appendix(body):
    """Appendix Skilled Occupations' HTML body -> {table: {code: {...}}}. Table 1/1a: code + title, related titles, going rate,
    90%, 80%, 70% (option E), PhD; Tables 3/3a: their own columns; Table 6: code + title, related titles."""
    heads = [(m.start(), text(m.group(1))) for m in re.finditer(r"<h[2-4][^>]*>(.*?)</h[2-4]>", body, re.S)]
    out = {}
    for i, (pos, title) in enumerate(heads):
        m = re.match(r"Table (\w+):", title)
        if not m:
            continue
        end = heads[i + 1][0] if i + 1 < len(heads) else len(body)
        seg = body[pos:end]
        t = m.group(1).lower()
        rows = {}
        for tr in re.findall(r"<tr>(.*?)</tr>", seg, re.S):
            cells = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)
            if not cells:
                continue
            first = text(cells[0])
            mm = re.match(r"(\d{4})\s+(.*)", first)
            if not mm:
                continue
            code, ttl = mm.group(1), mm.group(2).strip()
            rel = [text(x) for x in re.split(r"<br\s*/?>", cells[1])] if len(cells) > 1 else []
            rel = [re.sub(r"^•\s*", "", x).strip() for x in rel if x.strip(" •")]
            row = {"title": ttl, "related_titles": rel}
            if t in ("1", "1a"):
                row["going_rate"] = money(text(cells[2])) if len(cells) > 2 else None
                row["rate_70"] = money(text(cells[5])) if len(cells) > 5 else None
            rows[code] = row
        out[t] = rows
    return out


def parse_tsl_page(body):
    """The Appendix Temporary Shortage List page (from 1 Jan 2027): code, criteria, removal date."""
    out = {}
    for tr in re.findall(r"<tr>(.*?)</tr>", body, re.S):
        cells = [text(c) for c in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
        if len(cells) >= 2:
            m = re.match(r"(\d{4})\s+(.*?)\s+[–-]\s+(.*)", cells[0])
            d = re.search(r"(\d{1,2} \w+ \d{4})", cells[-1])
            if m:
                until = datetime.datetime.strptime(d.group(1), "%d %B %Y").date().isoformat() if d else ""
                out[m.group(1)] = {"scope": m.group(3).strip(), "until": until}
    return out


def ons_descriptions(path):
    import openpyxl   # read only
    wb = openpyxl.load_workbook(path, read_only=True)
    out = {}
    for r in wb["SOC2020 descriptions"].iter_rows(values_only=True):
        code = str(r[4] or "")
        if re.fullmatch(r"\d{4}", code):
            tasks = [x.strip(" ~") for x in str(r[9] or "").split("\n") if x.strip(" ~")]
            out[code] = {"description": str(r[7] or "").strip(), "tasks": tasks}
    return out


def ons_index(path):
    import openpyxl   # read only
    wb = openpyxl.load_workbook(path, read_only=True)
    out = []
    for i, r in enumerate(wb["SOC2020 coding index"].iter_rows(values_only=True)):
        if i == 0:
            continue
        code = str(r[6] or "")
        if code[:3] not in INDEX_MINOR:
            continue
        natural = str(r[21] or "").strip() or str(r[8] or "")
        out.append({"title": natural.lower(), "code": code, "sug": str(r[7] or ""), "add": str(r[9] or "") if r[9] else "", "ind": str(r[10] or "") if r[10] else ""})
    return out


def ho_grants(path):
    """Home Office visas by occupation (Data_Occ_D02): Skilled Worker entry-clearance grants per code, the latest four quarters."""
    import openpyxl   # read only
    wb = openpyxl.load_workbook(path, read_only=True)
    rows, qs = [], set()
    for i, r in enumerate(wb["Data_Occ_D02"].iter_rows(values_only=True)):
        if i < 4 or r[5] != "Skilled Worker" or not r[10]:
            continue
        q = str(r[1])
        qs.add(q)
        rows.append((q, str(r[10])[:4], r[11] if isinstance(r[11], (int, float)) else 0))
    last4 = sorted(qs)[-4:]
    out = {}
    for q, code, n in rows:
        if q in last4:
            out[code] = out.get(code, 0) + n
    return out, f"{last4[0]} to {last4[-1]}" if last4 else ""


def ssc_tasks(path, codes):
    """UK Standard Skills Classification, "SUGs to Tasks": per six-digit sub-group of each code, its title and top 12 tasks by
    Average Importance (shortened)."""
    import openpyxl   # read only
    wb = openpyxl.load_workbook(path, read_only=True)
    subs = {}
    for i, r in enumerate(wb["SUGs to Tasks"].iter_rows(values_only=True)):
        if i == 0 or not r[0]:
            continue
        sug = str(r[0])
        if sug[:4] not in codes:
            continue
        s = subs.setdefault(sug, {"title": str(r[1] or ""), "tasks": []})
        try:
            imp = float(r[7] or 0)
        except ValueError:
            imp = 0
        s["tasks"].append((imp, str(r[4] or "").strip(), str(r[9] or "") == "Y"))
    out = {}
    for sug, s in sorted(subs.items()):
        top = sorted(s["tasks"], key=lambda x: -x[0])[:12]
        out.setdefault(sug[:4], {})[sug] = {"title": s["title"], "tasks": [short(t, 90) for _, t, _ in top]}
    return out


def short(s, n):
    s = re.sub(r"\s+", " ", s).strip().rstrip(".")
    return s if len(s) <= n else s[:n - 1].rsplit(" ", 1)[0] + "…"


def build(appendix_body, appendix_meta, tsl, vol1, index, grants, ssc, tsl_source):
    """The data files from parsed parts. Returns (soc, ssc_json, problems)."""
    tables = parse_appendix(appendix_body)
    level = {"1": "rqf6", "3": "rqf6", "1a": "rqf3_5", "3a": "rqf3_5", "6": "ineligible"}
    codes, problems = {}, []
    for t in ("1", "1a", "3", "3a", "6"):
        for code, row in tables.get(t, {}).items():
            if code in codes:
                continue
            e = {"title": row["title"], "table": t, "level": level[t], "major_group": code[0], "related_titles": row["related_titles"]}
            if t in ("1", "1a"):
                e["going_rate"] = row.get("going_rate")
                r70 = row.get("rate_70")
                e["new_entrant_rate"] = max(FLOOR, r70) if r70 else None   # the appendix's own 70% column (option E), never calculated
            t_ = tsl.get(code)
            e["tsl"] = {"on": True, "until": t_["until"], "scope": t_["scope"]} if t_ else {"on": False}
            if code in grants[0]:
                e["grants_last_year"] = grants[0][code]
            if code in CANDIDATES and code in vol1:
                e["description"] = short(vol1[code]["description"], 260)
                e["tasks"] = [short(x, 110) for x in vol1[code]["tasks"][:6]]
            codes[code] = e
    codes["7"] = {"title": "Sales and customer service occupations (major group 7)", "table": "6", "level": "ineligible", "major_group": "7",
                  "related_titles": ["Sales assistants", "Telephone salespersons", "Sales supervisors", "Customer service occupations"], "tsl": {"on": False},
                  "description": "Sales assistants, telesales, call centre and customer service work: selling to a script, taking orders and handling customer queries.",
                  "tasks": ["sells goods or services by telephone or face to face", "takes orders and handles customer queries", "follows a script and targets for calls or sales"]}
    counts = {t: len(tables.get(t, {})) for t in ("1", "1a", "3", "3a", "6")}
    for t, n in EXPECT_COUNTS.items():
        if counts.get(t) != n:
            problems.append(f"Table {t} has {counts.get(t)} codes (expected {n})")
    for code, (t, rate, ne) in EXPECT_CODES.items():
        e = codes.get(code) or {}
        if e.get("table") != t or (rate and e.get("going_rate") != rate) or (ne and e.get("new_entrant_rate") != ne):
            problems.append(f"{code} moved: table {e.get('table')}, going rate {e.get('going_rate')}, new-entrant {e.get('new_entrant_rate')}")
    for code, on in EXPECT_TSL.items():
        if bool((codes.get(code) or {}).get("tsl", {}).get("on")) != on:
            problems.append(f"{code} Temporary Shortage List changed")
    soc = {"source": {"link": "https://www.gov.uk/guidance/immigration-rules/immigration-rules-appendix-skilled-occupations", **appendix_meta,
                      "tsl": tsl_source, "grants": f"Home Office, Sponsored work entry clearance visas by occupation (SOC 2020), Skilled Worker grants, {grants[1]}",
                      "ons": "ONS SOC 2020 Volume 1 descriptions and Volume 2 coding index (reduced to the minor groups the agent meets)"},
           "counts": counts, "candidates": CANDIDATES, "codes": codes,
           "title_index": index}
    return soc, {"source": "UK Standard Skills Classification v1.0.0 (Skills England; Warwick IER, University of Sheffield, Omnifolio), SUGs to Tasks, top 12 by Average Importance",
                 "codes": ssc}, problems


def lean(soc, ssc):
    """The workflow's copy (src/nodes/_uksoc.js, inserted at build time with //@uksoc): per code [title, table, going rate,
    new-entrant rate, TSL until or '', TSL scope, grants]; candidates' description and tasks; SSC tasks; the index titles whose code is not
    RQF 6 (the 3d check "an exact-title ONS entry in Table 1a")."""
    codes = {c: [e["title"], e["table"], e.get("going_rate") or 0, e.get("new_entrant_rate") or 0, e["tsl"].get("until", "") if e["tsl"].get("on") else "",
                 e["tsl"].get("scope", "") if e["tsl"].get("on") else "", e.get("grants_last_year") or 0] for c, e in soc["codes"].items()}
    cand = {c: {"d": soc["codes"][c].get("description", ""), "t": soc["codes"][c].get("tasks", [])[:4]} for c in soc["candidates"] if c in soc["codes"]}
    low = {}
    for x in soc["title_index"]:
        e = soc["codes"].get(x["code"])
        if e and e["level"] != "rqf6" and not x["ind"] and x["title"] not in low:
            low[x["title"]] = x["code"]
    tasks = {c: {sug: [v["title"], v["tasks"][:6]] for sug, v in subs.items()} for c, subs in ssc["codes"].items()}
    src = soc["source"]
    return {"v": src.get("public_updated_at", "")[:10], "fetched": src.get("fetched", ""), "codes": codes}, {"cand": cand, "ssc": tasks}, low


def write_all(soc, ssc_json):
    DATA.mkdir(parents=True, exist_ok=True)
    (DATA / "uk_soc.json").write_text(json.dumps(soc, indent=1, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")
    (DATA / "uk_ssc_tasks.json").write_text(json.dumps(ssc_json, indent=1, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")
    js = ROOT / "src/nodes/_uksoc.js"
    js.write_text("// UK job codes (12 Dec 2026): generated by tools/uk_official_data.py from src/data/uk_soc.json and uk_ssc_tasks.json. Do not edit by hand.\n"
                  "// Appendix Skilled Occupations (GOV.UK), HC 791's Temporary Shortage List, ONS SOC 2020, Home Office grants, the UK Standard Skills\n"
                  "// Classification (Open Government Licence). Inserted at build time with //@uksoc.\n"
                  "// Three constants, each put only into the Code nodes that name it: UKSOC (codes), UKSOC_CAND (candidates' descriptions and\n"
                  "// SSC tasks, for the prompts) and UKSOC_LOW (ONS index titles whose code is not RQF 6).\n"
                  + "".join(f"const {k} = " + json.dumps(v, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + ";\n"
                            for k, v in zip(("UKSOC", "UKSOC_CAND", "UKSOC_LOW"), lean(soc, ssc_json))), encoding="utf-8")
    return js


def build_from_folder(folder):
    f = pathlib.Path(folder)
    body = (f / "appendix_skilled_occupations_2026-12-10.html").read_text(encoding="utf-8")
    man = {x["file"]: x for x in json.loads((f / "manifest.json").read_text())}
    m = man.get("appendix_skilled_occupations_2026-12-10.html", {})
    meta = {"public_updated_at": m.get("source_date", ""), "fetched": (m.get("retrieved_at") or "")[:10], "sha256": m.get("sha256", "")}
    tsl = {c: {"scope": s, "until": HC791["until"]} for c, s in HC791["codes"].items()}
    vol1 = ons_descriptions(f / "ons_soc2020_volume1_descriptions_2026-08-27.xlsx")
    index = ons_index(f / "ons_soc2020_coding_index_v14_2026-08-27.xlsx")
    grants = ho_grants(f / "home_office_visas_by_occupation_ye_sep_2026.xlsx")
    ssc = ssc_tasks(f / "SSC - Tasks - v1.0.0 - 20260427.xlsx", set(CANDIDATES))
    soc, ssc_json, problems = build(body, meta, tsl, vol1, index, grants, ssc, {"link": HC791["link"], "note": "HC 791 (laid 10 Dec 2026), for certificates issued from 1 Jan 2027"})
    if problems:
        print("NOT WRITTEN: " + "; ".join(problems)); return 1
    js = write_all(soc, ssc_json)
    print(f"wrote src/data/uk_soc.json ({len(soc['codes'])} codes, index {len(index)} titles), src/data/uk_ssc_tasks.json, {js.relative_to(ROOT)} ({js.stat().st_size // 1024} KB); counts {soc['counts']}")
    return 0


# ---------- the daily fetch ----------
def get(url, accept="application/json", timeout=40):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read()


def files_dir(arg):
    if arg:
        return pathlib.Path(arg).expanduser()
    try:
        wf = json.loads((ROOT / "private/job_search_agent_configured.json").read_text())
        code = next(n for n in wf["nodes"] if n["name"] == "Config")["parameters"]["jsCode"]
        m = re.search(r"files_dir:\s*'([^']+)'", code)
        if m:
            return pathlib.Path(m.group(1))
    except Exception:
        pass
    return pathlib.Path.home() / ".n8n-files/job-agent"


def body_of(doc):
    d = doc.get("details") or {}
    if "parts" in d:
        return json.dumps(d["parts"], sort_keys=True)
    if "body" in d:
        return d["body"] if isinstance(d["body"], str) else json.dumps(d["body"], sort_keys=True)
    return json.dumps({"details": d, "links": {k: [x.get("base_path") for x in v] for k, v in (doc.get("links") or {}).items() if k in ("documents", "children")}}, sort_keys=True)


def sha(b):
    return hashlib.sha256(b if isinstance(b, bytes) else b.encode("utf-8")).hexdigest()


class Store:
    def __init__(self, base):
        self.base = base / "official"
        self.base.mkdir(parents=True, exist_ok=True)
        self.mf = self.base / "manifest.json"
        try:
            self.man = json.loads(self.mf.read_text())
        except Exception:
            self.man = []

    def last(self, sid):
        for x in reversed(self.man):
            if x["source"] == sid and x.get("ok"):
                return x
        return None

    def save(self, sid, raw, ext, entry):
        d = self.base / sid
        d.mkdir(exist_ok=True)
        p = d / f"{TODAY}.{ext}"
        p.write_bytes(raw)
        prev = self.last(sid)
        entry.update({"source": sid, "fetched_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"), "sha256": entry.get("sha256") or sha(raw),
                      "bytes": len(raw), "file": str(p.relative_to(self.base)), "ok": True})
        entry["changed"] = bool(prev and prev["sha256"] != entry["sha256"])
        entry["keep"] = entry["changed"] or not prev
        self.man.append(entry)
        return entry, prev

    def fail(self, sid, why, url):
        self.man.append({"source": sid, "link": url, "fetched_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"), "ok": False, "error": why[:200]})

    def prune(self):
        cut = (datetime.date.today() - datetime.timedelta(days=30)).isoformat()
        keep = {x["file"] for x in self.man if x.get("keep") and x.get("file")}
        for d in self.base.iterdir():
            if d.is_dir():
                for p in d.iterdir():
                    if p.stem < cut and str(p.relative_to(self.base)) not in keep:
                        p.unlink()
        self.mf.write_text(json.dumps(self.man[-3000:], indent=1) + "\n")


def ssc_call(path):
    """The Skills Classification Explorer API through the owner's private helper (its key stays in n8n's credentials).
    Returns (status, json) or (None, why) when there is no helper or no key."""
    helper = ROOT / "private/ssc_api.mjs"
    if not helper.exists():
        return None, "no key yet (private/ssc_api.mjs not set up)"
    r = subprocess.run(["node", str(helper), "GET", path], capture_output=True, text=True, timeout=240)
    try:
        j = json.loads(r.stdout)
    except Exception:
        return None, (r.stderr or r.stdout).strip().splitlines()[-1:] or "no answer"
    if j.get("skipped"):
        return None, j.get("skipped")
    return j.get("status"), j.get("body")


def daily(base):
    st = Store(base)
    status = {"date": TODAY, "rows": [], "alerts": [], "changes": []}
    soc_path = DATA / "uk_soc.json"
    soc_cur = json.loads(soc_path.read_text()) if soc_path.exists() else {}
    weekly_due = lambda sid: not st.last(sid) or (datetime.date.today() - datetime.date.fromisoformat(st.last(sid)["fetched_at"][:10])).days >= 7
    for s in SOURCES:
        sid, row = s["id"], {"source": s["id"], "own_date": "", "fetched": "no", "changed": "no"}
        try:
            if s.get("weekly") and not weekly_due(sid):
                p = st.last(sid)
                row.update({"own_date": p.get("own_date", ""), "fetched": f"weekly (last {p['fetched_at'][:10]})"})
                status["rows"].append(row); continue
            if "path" in s:
                url = CONTENT + s["path"]
                try:
                    code, raw = get(url)
                except urllib.error.HTTPError as e:
                    if e.code == 404 and s.get("expect_404_until") and TODAY < s["expect_404_until"]:
                        row.update({"fetched": "404 (expected before " + s["expect_404_until"] + ")"}); status["rows"].append(row); continue
                    raise
                doc = json.loads(raw)
                b = body_of(doc)
                ent, prev = st.save(sid, raw, "json", {"link": url, "own_date": doc.get("public_updated_at", ""), "sha256": sha(b), "title": doc.get("title", "")})
                row.update({"own_date": ent["own_date"][:10], "fetched": "yes", "changed": "yes" if ent["changed"] else "no"})
                if ent["changed"]:
                    status["changes"].append(f"{doc.get('title', sid)} changed (own date {ent['own_date'][:10]})")
                    after_change(s, doc, b, prev, st, status, soc_cur, base)
                elif s["on"] == "rebuild" and sid == "appendix_tsl" and not prev:
                    after_change(s, doc, b, prev, st, status, soc_cur, base)
                if sid == "sponsor_register":
                    reg = base / "sponsor_register.csv"
                    if reg.exists():
                        ent["register_file_sha256"] = sha(reg.read_bytes()); ent["register_file_date"] = datetime.date.fromtimestamp(reg.stat().st_mtime).isoformat()
            elif "page" in s:
                code, raw = get(s["page"], "text/html")
                links = sorted(set(re.findall(r'href="([^"]+\.xlsx)"', raw.decode("utf-8", "replace"))))
                ent, prev = st.save(sid, raw, "html", {"link": s["page"], "own_date": ";".join(x.rsplit("/", 1)[-1] for x in links)[:300], "sha256": sha("\n".join(links))})
                row.update({"own_date": (ent["own_date"].split(";")[0])[:40], "fetched": "yes", "changed": "yes" if ent["changed"] else "no"})
                if ent["changed"]:
                    status["alerts"].append(f"ONS published a new file on {sid.replace('_', ' ')}: download it into private/agent_inbox/uk_soc/ and run tools/uk_official_data.py --build (the title index and descriptions)")
            elif "ons_api" in s:
                code, raw = get(s["ons_api"])
                items = [x for x in json.loads(raw).get("items", []) if x["id"].startswith("ashe")]
                newest = max((x.get("last_updated", "") for x in items), default="")
                ent, prev = st.save(sid, json.dumps(items, sort_keys=True).encode(), "json", {"link": s["ons_api"], "own_date": newest})
                row.update({"own_date": newest[:10], "fetched": "yes", "changed": "yes" if ent["changed"] else "no"})
                chk = subprocess.run([sys.executable, str(ROOT / "tools/uk_pay_update.py"), "--check"], capture_output=True, text=True, timeout=90)
                if "NEW EDITION" in chk.stdout:
                    status["alerts"].append("ONS earnings: " + chk.stdout.strip().splitlines()[-1] + " (then rebuild and publish)")
                    row["changed"] = "yes"
            elif "ssc" in s:
                code, j = ssc_call(s["ssc"])
                if code is None:
                    row.update({"fetched": f"skipped: {j}"}); status["rows"].append(row); continue
                if code in (401, 403, 429):
                    row.update({"fetched": f"stopped for the day: HTTP {code}"}); status["alerts"].append(f"Skills Classification API answered {code}: API use stopped for today"); status["rows"].append(row); continue
                raw = json.dumps(j, sort_keys=True).encode()
                ent, prev = st.save(sid, raw, "json", {"link": "https://skillsclassification.org/api" + s["ssc"], "own_date": ""})
                row.update({"fetched": "yes", "changed": "yes" if ent["changed"] else "no"})
                if ent["changed"]:
                    status["alerts"].append("Skills classification updated: download the changed file again (the downloads page needs your sign-in)")
        except Exception as e:
            st.fail(sid, f"{type(e).__name__}: {e}", s.get("path") or s.get("page") or s.get("ons_api") or "")
            row.update({"fetched": f"FAILED ({type(e).__name__}): yesterday's copy kept"})
            status["alerts"].append(f"{sid}: fetch failed ({type(e).__name__}); yesterday's copy kept")
        status["rows"].append(row)
        time.sleep(0.25)
    st.prune()
    src = (soc_cur.get("source") or {})
    status["rules_date"] = (src.get("public_updated_at") or "")[:10]
    (st.base / "status.json").write_text(json.dumps(status, indent=1) + "\n")
    return status


def after_change(s, doc, b, prev, st, status, soc_cur, base):
    on, sid = s["on"], s["id"]
    if on == "statement":
        old = set()
        if prev:
            try:
                old = set(re.findall(r'"title": "([^"]+)"', (st.base / prev["file"]).read_text()))
            except Exception:
                pass
        new = [d.get("title", "") for d in ((doc.get("links") or {}).get("documents") or []) if d.get("title") not in old]
        for t in new[:5]:
            status["alerts"].append(f"New Statement of Changes: {t}")
        if not new:
            status["alerts"].append(f"{doc.get('title', sid)} changed")
    elif on == "rebuild":
        rebuild(doc if sid == "appendix_skilled_occupations" else None, doc if sid == "appendix_tsl" else None, status, soc_cur)
    elif on == "crosscheck":
        rates = {}
        for tr in re.findall(r"<tr>(.*?)</tr>", b, re.S):
            cells = [text(c) for c in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
            m = re.match(r"(\d{4})\b", cells[0]) if cells else None
            if m and len(cells) > 1:
                rates[m.group(1)] = money(cells[-1]) or money(cells[1])
        diff = [c for c, v in rates.items() if v and c in soc_cur.get("codes", {}) and soc_cur["codes"][c].get("new_entrant_rate") and max(FLOOR, v) != soc_cur["codes"][c]["new_entrant_rate"]]
        if diff:
            status["alerts"].append(f"New-entrant rates page differs from the appendix's 70% column for {', '.join(diff[:8])}: review")
    elif on == "fees":
        status["alerts"].append(f"GOV.UK guide changed: {doc.get('title', sid)} (fees, the skills charge or a student or graduate route length may have changed)")
    elif on == "ho":
        atts = (doc.get("details") or {}).get("attachments") or []
        hit = [a for a in atts if re.search(r"visas by occupation", a.get("title", ""), re.I)]
        if hit:
            try:
                _, raw = get(hit[0]["url"], "*/*", 120)
                p = st.base / sid / f"{TODAY}_occupation.xlsx"
                p.write_bytes(raw)
                grants = ho_grants(p)
                if soc_cur.get("codes"):
                    for c, n in grants[0].items():
                        if c in soc_cur["codes"]:
                            soc_cur["codes"][c]["grants_last_year"] = n
                    soc_cur["source"]["grants"] = f"Home Office, Sponsored work entry clearance visas by occupation (SOC 2020), Skilled Worker grants, {grants[1]}"
                    ssc_json = json.loads((DATA / "uk_ssc_tasks.json").read_text())
                    write_all(soc_cur, ssc_json)
                    status["alerts"].append(f"Home Office occupation grants refreshed ({grants[1]}): rebuild and publish")
            except Exception as e:
                status["alerts"].append(f"Home Office occupation file not read ({type(e).__name__}): grants kept")
        status["alerts"].append("Home Office data tables page updated")


def rebuild(app_doc, tsl_doc, status, soc_cur):
    """A changed appendix (or the new shortage-list page) rebuilds src/data/uk_soc.json from the saved copy, keeping the ONS,
    Home Office and SSC parts of the current file. Changed counts or a moved code keep the last good file."""
    if not soc_cur.get("codes"):
        status["alerts"].append("uk_soc.json missing: run tools/uk_official_data.py --build first"); return
    if app_doc is None:
        base = (ROOT / "private/agent_inbox/uk_soc/appendix_skilled_occupations_2026-12-10.html")
        app_body = base.read_text(encoding="utf-8") if base.exists() else ""
        meta = {k: soc_cur["source"].get(k) for k in ("public_updated_at", "fetched", "sha256")}
    else:
        app_body = (app_doc.get("details") or {}).get("body", "")
        meta = {"public_updated_at": app_doc.get("public_updated_at", ""), "fetched": TODAY, "sha256": sha(app_body)}
    if tsl_doc is not None:
        tsl = parse_tsl_page((tsl_doc.get("details") or {}).get("body", ""))
        tsl_src = {"link": CONTENT.replace("/api/content", "") + "/guidance/immigration-rules/immigration-rules-appendix-temporary-shortage-list", "public_updated_at": tsl_doc.get("public_updated_at", "")}
    else:
        tsl = {c: {"scope": (e.get("tsl") or {}).get("scope", ""), "until": e["tsl"]["until"]} for c, e in soc_cur["codes"].items() if (e.get("tsl") or {}).get("on") and c != "7"}
        tsl_src = soc_cur["source"].get("tsl")
    vol1 = {c: {"description": e.get("description", ""), "tasks": e.get("tasks", [])} for c, e in soc_cur["codes"].items()}
    grants = ({c: e["grants_last_year"] for c, e in soc_cur["codes"].items() if "grants_last_year" in e}, (soc_cur["source"].get("grants") or "").rsplit(", ", 1)[-1])
    ssc = json.loads((DATA / "uk_ssc_tasks.json").read_text())["codes"]
    soc, ssc_json, problems = build(app_body, meta, tsl, vol1, soc_cur.get("title_index", []), grants, ssc, tsl_src)
    if problems:
        status["alerts"].append("UK occupation tables changed: review before use (" + "; ".join(problems[:4]) + "). The last good file is kept.")
        return
    write_all(soc, ssc_json)
    status["alerts"].append("UK occupation data rebuilt from the changed rules: rebuild the workflow and publish (node src/build.mjs, configure, reimport)")


def check(base):
    try:
        status = json.loads((base / "official/status.json").read_text())
    except Exception:
        print("No daily fetch yet (official/status.json missing)."); return 1
    print(f"Official UK data, fetch of {status['date']} (rules in use: tables of {status.get('rules_date') or '?'})")
    print(f"{'source':32} {'own date':12} {'fetched today':42} changed")
    for r in status["rows"]:
        print(f"{r['source']:32} {r['own_date'][:12]:12} {r['fetched'][:42]:42} {r['changed']}")
    for a in status.get("changes", []) + status.get("alerts", []):
        print("- " + a)
    return 0


def selftest():
    """The parsers on made-up pages (no network): Appendix Skilled Occupations tables, the shortage list page, money()."""
    app = ("<h2>Table 1: Eligible occupations</h2><table><tr><td>2431 Management consultants and business analysts</td>"
           "<td>• Business analyst<br>• Management consultant</td><td>£52,500 (£26.92 per hour)</td><td>x</td><td>x</td><td>£36,800</td></tr></table>"
           "<h2>Table 6: Ineligible occupations</h2><table><tr><td>3549 Business associate professionals n.e.c.</td><td>• Sales operations analyst</td></tr></table>")
    t = parse_appendix(app)
    tsl = parse_tsl_page("<table><tr><td>3544 Data analysts – all jobs</td><td>1 Jan 2027</td><td>31 December 2027</td></tr></table>")
    checks = [
        (t.get("1", {}).get("2431", {}).get("going_rate") == 52500, "Table 1 going rate"),
        (t.get("1", {}).get("2431", {}).get("rate_70") == 36800, "Table 1 70% rate"),
        ("Business analyst" in t.get("1", {}).get("2431", {}).get("related_titles", []), "related titles"),
        ("3549" in t.get("6", {}), "Table 6 code"),
        (tsl.get("3544", {}).get("until") == "2027-12-31", "shortage list end date"),
    ]
    # the daily fetch with get() stubbed (no network) in a throwaway folder: a changed hash is a change, a failed fetch keeps the
    # last copy, and an appendix whose tables no longer match keeps the last good uk_soc.json (and raises the alert)
    import tempfile
    global get, SOURCES
    real_get, real_sources = get, SOURCES
    bodies = iter([b'{"title": "T", "public_updated_at": "2026-12-01", "details": {"body": "one"}}',
                   b'{"title": "T", "public_updated_at": "2026-12-02", "details": {"body": "two"}}', None])
    def fake_get(url, accept="application/json", timeout=40):
        x = next(bodies)
        if x is None:
            raise urllib.error.URLError("stubbed failure")
        return 200, x
    try:
        get, SOURCES = fake_get, [{"id": "selftest_page", "path": "/selftest", "on": "fees"}]
        with tempfile.TemporaryDirectory() as tmp:
            base = pathlib.Path(tmp)
            r1, r2, r3 = daily(base), daily(base), daily(base)
            kept = (base / "official" / json.loads((base / "official/manifest.json").read_text())[1]["file"]).exists()
            checks += [(r1["rows"][0]["changed"] == "no" and r1["rows"][0]["fetched"] == "yes", "first fetch saved, no change"),
                       (r2["rows"][0]["changed"] == "yes" and any("GOV.UK guide changed" in a for a in r2["alerts"]), "a changed hash is a change"),
                       (r3["rows"][0]["fetched"].startswith("FAILED") and kept, "a failed fetch keeps the last copy")]
            soc_cur = json.loads((DATA / "uk_soc.json").read_text())
            before = (DATA / "uk_soc.json").read_bytes()
            st = {"alerts": []}
            rebuild({"details": {"body": app}, "public_updated_at": "2026-12-12"}, None, st, soc_cur)
            checks.append((any("last good file is kept" in a for a in st["alerts"]) and (DATA / "uk_soc.json").read_bytes() == before, "changed table counts keep the last good file"))
    finally:
        get, SOURCES = real_get, real_sources
    bad = [m for ok, m in checks if not ok]
    print("SELFTEST " + ("PASS" if not bad else "FAIL: " + ", ".join(bad)))
    return 1 if bad else 0


def main(argv):
    if "--selftest" in argv:
        return selftest()
    arg = lambda k: argv[argv.index(k) + 1] if k in argv and argv.index(k) + 1 < len(argv) else None
    if "--build" in argv:
        return build_from_folder(arg("--from") or ROOT / "private/agent_inbox/uk_soc")
    base = files_dir(arg("--dir"))
    if "--check" in argv:
        return check(base)
    if "--if-due" in argv:
        try:
            if json.loads((base / "official/status.json").read_text()).get("date") == TODAY:
                print(f"official data already fetched today ({TODAY})"); return 0
        except Exception:
            pass
    st = daily(base)
    print(f"official data {st['date']}: {sum(1 for r in st['rows'] if r['fetched'] == 'yes')} fetched, {sum(1 for r in st['rows'] if r['changed'] == 'yes')} changed, {len(st['alerts'])} alerts")
    for a in st["alerts"]:
        print("- " + a)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
