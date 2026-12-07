#!/usr/bin/env python3
"""Find one role's pack, posting, Pipeline row and strengths/gaps for interview prep (6 Dec 2026).

Usage: python3 locate.py <Pipeline ID or job link> [--apps private/Applications] [--files-dir ~/.n8n-files/job-agent] [--make] [--json]

Looks through private/Applications/<date>/ (newest first): pipeline.json for the row, candidates.json and the pack folders for
the pack; and through files_dir for strengths_gaps_<date>_<run>.json. --make creates <pack folder>_interview/ with prep.md and
practice_log.md when they do not exist (or private/Applications/interviews/<ID>_<Company>/ when there is no pack). Read only otherwise.
"""
import json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[3]


def canon(u):
    u = re.sub(r"^https?://(www\.)?", "", str(u or "").strip().lower()).split("#")[0].rstrip("/")
    m = re.search(r"linkedin\.com/jobs/view/(?:[^/]*-)?(\d+)", u)
    return "li:" + m.group(1) if m else u


def load(p):
    try:
        return json.loads(pathlib.Path(p).read_text(encoding="utf-8"))
    except Exception:
        return None


def find(key, apps, files_dir):
    want_id = str(key).strip() if re.fullmatch(r"\d+", str(key).strip()) else None
    want_link = None if want_id else canon(key)
    days = sorted([d for d in apps.iterdir() if d.is_dir() and re.fullmatch(r"\d{4}-\d{2}-\d{2}", d.name)], reverse=True)
    row, pack, day_of_row = None, None, None
    for d in days:
        rows = (load(d / "pipeline.json") or {}).get("rows") if isinstance(load(d / "pipeline.json"), dict) else load(d / "pipeline.json")
        for r in rows or []:
            links = [canon(r.get(k)) for k in ("job_link", "apply_link", "linkedin_link") if r.get(k)]
            if (want_id and str(r.get("id")) == want_id) or (want_link and want_link in links):
                row, day_of_row = r, d.name
                break
        if row:
            break
    pid = str(row.get("id")) if row else want_id
    for d in days:
        c = load(d / "candidates.json") or {}
        for p in c.get("picks", []) if isinstance(c, dict) else []:
            if (pid and str(p.get("id")) == pid) or (want_link and want_link in [canon(p.get(k)) for k in ("job_link", "apply_link", "linkedin_link")]):
                folder = ROOT / p["pack"] if p.get("pack") and not pathlib.Path(p["pack"]).is_absolute() else pathlib.Path(p.get("pack") or "")
                if p.get("pack") and folder.is_dir():
                    pack = folder
                    break
        if pack:
            break
    sg = None
    for f in sorted(pathlib.Path(files_dir).expanduser().glob("strengths_gaps_*.json"), reverse=True):
        data = (load(f) or {}).get("rows") or {}
        if pid and pid in data:
            sg = {**data[pid], "file": f.name}
            break
    jd = pack / "job_description.txt" if pack and (pack / "job_description.txt").exists() else None
    return {"pipeline_id": pid, "row": row, "row_from": day_of_row, "pack": str(pack) if pack else "", "job_description": str(jd) if jd else "",
            "strengths": (sg or {}).get("strengths", []), "gaps": (sg or {}).get("gaps", []), "strengths_gaps_file": (sg or {}).get("file", "")}


def make(res, apps):
    if res["pack"]:
        folder = pathlib.Path(res["pack"] + "_interview")
    else:
        co = re.sub(r"[^A-Za-z0-9]", "", ((res.get("row") or {}).get("company") or "role"))
        folder = apps / "interviews" / f"{res['pipeline_id'] or 'new'}_{co}"
    folder.mkdir(parents=True, exist_ok=True)
    head = f"# Interview prep: {(res.get('row') or {}).get('company', '')} - {(res.get('row') or {}).get('role', '')} (Pipeline ID {res['pipeline_id']})\n"
    for name, body in (("prep.md", head + "\n(Sections 1-7 of the interview-prep skill go here.)\n"), ("practice_log.md", head.replace("Interview prep", "Practice log"))):
        f = folder / name
        if not f.exists():
            f.write_text(body, encoding="utf-8")
    return str(folder)


def main(argv):
    args, apps, files_dir, mk, js = [], ROOT / "private/Applications", "~/.n8n-files/job-agent", False, False
    i = 0
    while i < len(argv):
        if argv[i] == "--apps": apps = pathlib.Path(argv[i + 1]); i += 2; continue
        if argv[i] == "--files-dir": files_dir = argv[i + 1]; i += 2; continue
        if argv[i] == "--make": mk = True; i += 1; continue
        if argv[i] == "--json": js = True; i += 1; continue
        args.append(argv[i]); i += 1
    if not args:
        print(__doc__); return 2
    res = find(args[0], apps, files_dir)
    if mk:
        res["folder"] = make(res, apps)
    if js:
        print(json.dumps(res, indent=1, default=str))
    else:
        r = res.get("row") or {}
        print(f"Pipeline ID: {res['pipeline_id'] or '(not found)'}  {r.get('company', '')} - {r.get('role', '')}  [{r.get('status', '')}, {r.get('market', '')}]  (pipeline.json of {res['row_from'] or '-'})")
        print(f"Pack: {res['pack'] or '(none found)'}")
        print(f"Job description: {res['job_description'] or '(none: read the posting and save it in the process folder)'}")
        print(f"Strengths: {'; '.join(res['strengths']) or '(none saved)'}")
        print(f"Gaps: {'; '.join(res['gaps']) or '(none saved)'}" + (f"  [{res['strengths_gaps_file']}]" if res["strengths_gaps_file"] else ""))
        if mk:
            print(f"Process folder: {res['folder']}")
    return 0 if (res["row"] or res["pack"]) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
