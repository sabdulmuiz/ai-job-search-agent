#!/usr/bin/env python3
"""Apply a second reader's result to a pack (6 Dec 2026, item 5). See second_reader.md.

Usage: python3 second_reader_apply.py <pack folder> <cv.tex> [--notes <notes.md> --id <Pipeline ID> --label "<Company> - <Role>"] [--dry]

Reads <pack>/second_reader.json. Applies every remove_claim edit and every edit with a supported_by source; skips an edit
whose old text is not found exactly once in its file, and an unsupported edit. Writes <pack>/second_reader.md (must-haves
table, claims, what was applied or skipped) and, with --notes, one line under "## Second reader" in notes.md.
Prints "second reader: N edits applied, M claims removed".
"""
import json, pathlib, re, sys


def target(pack, cv, name):
    n = pathlib.Path(name).name
    if cv and n == cv.name:
        return cv
    if n.endswith(".tex") and cv:
        return cv
    return pack / n


def apply(pack, cv, dry=False):
    data = json.loads((pack / "second_reader.json").read_text(encoding="utf-8"))
    applied, removed, skipped = [], [], []
    cache = {}
    for e in data.get("edits", []):
        f = target(pack, cv, e.get("file", ""))
        kind = (e.get("kind") or "edit").strip()
        old, new = e.get("old", ""), e.get("new", "")
        if kind != "remove_claim" and not str(e.get("supported_by") or "").strip():
            skipped.append((e, "no source named: not applied"))
            continue
        if not f.exists():
            skipped.append((e, f"file not found: {f.name}"))
            continue
        text = cache.get(f) if f in cache else f.read_text(encoding="utf-8")
        n = text.count(old) if old else 0
        if n != 1:
            skipped.append((e, f"old text found {n} times in {f.name}"))
            cache[f] = text
            continue
        text = text.replace(old, new, 1)
        if f.suffix == ".tex" and not new.strip():
            text = re.sub(r"\n[ \t]*\n(?=[ \t]*\\resumeItem)", "\n", text)
        cache[f] = text
        (removed if kind == "remove_claim" else applied).append(e)
    if not dry:
        for f, t in cache.items():
            f.write_text(t, encoding="utf-8")
    return data, applied, removed, skipped


def report(pack, data, applied, removed, skipped):
    rows = ["# Second reader", "", "## Must-haves", "", "| Requirement | Where the CV shows it |", "|---|---|"]
    for m in data.get("must_haves", []):
        rows.append(f"| {m.get('requirement', '').replace('|', '/')} | {m.get('where', '').replace('|', '/')} |")
    rows += ["", "## Claims the sources do not support", ""]
    rows += [f"- {c.get('file', '')}: \"{c.get('text', '')}\" ({c.get('why', '')})" for c in data.get("claims", [])] or ["- none"]
    rows += ["", f"## Applied: {len(applied)} edits, {len(removed)} claims removed", ""]
    rows += [f"- {e.get('file', '')}: \"{e.get('old', '')[:80]}\" -> \"{e.get('new', '')[:80]}\" ({e.get('supported_by') or 'claim removed'})" for e in applied + removed] or ["- none"]
    rows += ["", "## Skipped", ""]
    rows += [f"- {e.get('file', '')}: \"{e.get('old', '')[:80]}\": {why}" for e, why in skipped] or ["- none"]
    (pack / "second_reader.md").write_text("\n".join(rows) + "\n", encoding="utf-8")


def notes_line(notes, pid, label, line):
    t = notes.read_text(encoding="utf-8") if notes.exists() else ""
    entry = f"- {label} (Linked Pipeline ID {pid}): {line}"
    pat = re.compile(rf"^- .*\(Linked Pipeline ID {re.escape(str(pid))}\): second reader:.*$", re.M)
    if pat.search(t):
        t = pat.sub(entry, t)
    elif re.search(r"^## Second reader\s*$", t, re.M):
        t = re.sub(r"(^## Second reader\s*\n\n?)", lambda m: m.group(1) + entry + "\n", t, count=1, flags=re.M)
    else:
        t = t.rstrip("\n") + "\n\n## Second reader\n\n" + entry + "\n"
    notes.write_text(t, encoding="utf-8")


def main(argv):
    args, opts, i = [], {}, 0
    while i < len(argv):
        if argv[i] in ("--notes", "--id", "--label"):
            opts[argv[i][2:]] = argv[i + 1]; i += 2; continue
        if argv[i] == "--dry":
            opts["dry"] = True; i += 1; continue
        args.append(argv[i]); i += 1
    if len(args) < 2:
        print(__doc__); return 2
    pack, cv = pathlib.Path(args[0]), pathlib.Path(args[1])
    data, applied, removed, skipped = apply(pack, cv, bool(opts.get("dry")))
    line = f"second reader: {len(applied)} edits applied, {len(removed)} claims removed"
    if not opts.get("dry"):
        report(pack, data, applied, removed, skipped)
        if opts.get("notes") and opts.get("id"):
            notes_line(pathlib.Path(opts["notes"]), opts["id"], opts.get("label", ""), line)
    for e, why in skipped:
        print(f"SKIPPED {e.get('file', '')}: {why}")
    print(line)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
