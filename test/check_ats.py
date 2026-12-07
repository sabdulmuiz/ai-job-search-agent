"""Checks tailor-cv's ats_check.py (27 Nov 2026) on a made-up CV and made-up job descriptions.

A matching job description scores 75 or more, a mismatched one under 60, a CV without its Skills heading fails parsing,
acronyms match their long forms, and a missing keyword is sorted into reword / add / ask.
Needs pdflatex and macOS (or pdftotext / PyMuPDF). Usage: python3 test/check_ats.py
"""
import importlib.util, pathlib, re, shutil, subprocess, sys, tempfile

R = pathlib.Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("ats_check", R / ".claude/skills/tailor-cv/ats_check.py")
ats = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ats)

PRE = r"""\documentclass[letterpaper,11pt]{article}
\pdfinterwordspaceon
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage{lmodern}
\usepackage{textcomp}
\usepackage[margin=0.6in]{geometry}
\usepackage{enumitem}
\usepackage{titlesec}
\input{glyphtounicode}
\pdfgentounicode=1
\pagestyle{empty}
\titleformat{\section}{\scshape\raggedright\large}{}{0em}{}[\titlerule]
\newcommand{\resumeItem}[1]{\item\small{#1}}
\newcommand{\role}[4]{\item\begin{tabular*}{0.97\textwidth}[t]{l@{\extracolsep{\fill}}r}\textbf{#1} & #2 \\ \textit{\small#3} & \textit{\small #4}\end{tabular*}}
\begin{document}
"""
BODY = r"""\begin{center}{\Huge \scshape Jordan Sample} \\ \small +44 7700 900123 \quad jordan.sample@example.com \quad Leeds, United Kingdom\end{center}
\section{Summary}
Revenue Operations Analyst with 3 years in B2B SaaS, building Salesforce reports, pipeline forecasts and Power BI dashboards for sales leaders.
\section{Professional Experience}
\begin{itemize}[leftmargin=0in,label={}]
\role{Revenue Operations Analyst}{Jan 2024 \textendash{} Present}{Northwind Analytics}{Leeds, United Kingdom}
\begin{itemize}
\resumeItem{Built 12 Salesforce dashboards and a weekly pipeline forecast in SQL and Excel used by 40 account executives.}
\resumeItem{Cut CRM data errors 30\% by setting up lead routing rules and a monthly data quality review.}
\resumeItem{Ran stakeholder management for 5 sales leaders, turning KPI definitions into Power BI reports.}
\end{itemize}
\role{Sales Operations Associate}{Jun 2022 \textendash{} Dec 2023}{Contoso Retail}{Manchester, United Kingdom}
\begin{itemize}
\resumeItem{Supported territory planning for 3 regions and kept HubSpot records clean across 2,000 accounts.}
\resumeItem{Wrote 20 process maps for quote-to-cash and trained 15 colleagues on the new workflow.}
\end{itemize}
\end{itemize}
\section{Skills}
Tools: Salesforce, HubSpot, SQL, Excel, Power BI, Tableau \\
Skills: Revenue Operations, Pipeline Management, Forecasting, Dashboards, Data Quality, Stakeholder Management, Communication
\section{Education}
\begin{itemize}[leftmargin=0in,label={}]
\role{University of Leeds}{Leeds, United Kingdom}{BSc Business Analytics}{2019 \textendash{} 2022}
\end{itemize}
\end{document}
"""
JD_GOOD = """Revenue Operations Analyst
About the role: you will own reporting and forecasting for our B2B SaaS sales team.
Requirements:
- 2+ years in RevOps or sales operations
- Strong SQL and Excel skills
- Experience with Salesforce and Power BI dashboards
- Pipeline management and forecasting
- Stakeholder management and clear communication
Nice to have:
- Tableau
- HubSpot
What we offer: hybrid working and a learning budget.
"""
JD_BAD = """Senior Platform Engineer
Requirements:
- 6+ years with Kubernetes, Terraform and AWS
- Strong Java and Go, CI/CD pipelines with Jenkins
- Experience with Kafka, PostgreSQL and microservices
Nice to have: Rust, GCP, Helm.
"""

fails = 0
def ok(cond, msg):
    global fails
    print(("PASS " if cond else "FAIL ") + msg)
    if not cond: fails += 1

# acronyms and long forms are the same keyword
n = ats.norm("Led RevOps and GTM work, owned KPIs and BI dashboards, ran CRM hygiene.")
ok(all(ats.found(k, n) for k in ("Revenue Operations", "Go-to-Market", "KPI", "Business Intelligence", "customer relationship management")),
   "acronyms: RevOps = Revenue Operations, GTM = Go-to-Market, KPIs = KPI, BI = Business Intelligence, CRM = customer relationship management")
ok(ats.found("data visualization", ats.norm("Data visualisation in Power BI")) and ats.found("dashboards", ats.norm("built a dashboard")),
   "spelling and plurals: visualization = visualisation, dashboards = dashboard")
ok(not ats.found("marketing technology", ats.norm("Marketing, Technology and Risk")), "a phrase does not run across a comma")
kws, req, nice = ats.jd_keywords(JD_GOOD, "Revenue Operations Analyst")
ok({"SQL", "Excel", "Salesforce"} <= req and {"Tableau", "HubSpot"} <= nice, f"required vs nice-to-have from the headings (required {sorted(req)[:8]}, nice {sorted(nice)})")

# ---- 4 Dec 2026 ATS request ----
# benefits, perks, about us and equal-opportunity text give no keywords; a perk sentence is skipped whole
JD_B1 = """Commercial Analyst
Requirements:
- Strong SQL and Excel
- Experience with Salesforce reporting
Benefits:
- Private healthcare, dental insurance and Tableau training budget
About us: we are a leading retailer with millions of customers using HubSpot.
We offer discounts and cashback with our Power BI partner.
We are an equal opportunity employer and celebrate diversity; Python skills are welcome.
"""
k1, r1, n1 = ats.jd_keywords(JD_B1, "Commercial Analyst")
ok({"SQL", "Excel", "Salesforce"} <= set(k1) and not ({"Tableau", "HubSpot", "Power BI", "Python"} & set(k1)),
   f"B1: keywords only from the role's own text; benefits, about us, perks and EEO dropped ({sorted(k1)})")
long_block = ("Requirements: Strong SQL and Excel skills for weekly reporting across the commercial team and its partners "
              "Facilitate workshops with sales leaders to agree KPI definitions and dashboards in Power BI for the region "
              "We are an equal opportunity employer and welcome applicants with Python skills from every background")
k1b, _, _ = ats.jd_keywords(long_block, "Analyst")
ok("Power BI" in k1b and "Python" not in k1b, f"B1: a long block with an EEO sentence is split, only that piece is skipped ({sorted(k1b)})")
# ambiguous tools only capitalised in a tools sentence; CRO next to conversion; ML; domain in an experience requirement; no set playbook
k2, _, _ = ats.jd_keywords("Requirements:\n- Make sure every segment of the market is covered.\n- You will make decisions with no set playbook.\n- Machine learning is not needed.\n", "Analyst")
ok(not ({"Segment", "Make", "playbooks"} & set(k2)), f"B2: 'Make sure', a lower-case 'segment' and 'no set playbook' are not keywords ({sorted(k2)})")
k2b, _, _ = ats.jd_keywords("Requirements:\n- Experience with tools such as Segment, Amplitude and Make.\n- Run CRO tests to lift conversion rate.\n- Build ML models.\n- 2+ years of experience in fintech.\n", "Analyst")
ok({"Segment", "Amplitude"} <= set(k2b) and any(k.lower() in ("cro", "conversion rate optimization") for k in k2b), f"B2: capitalised tools in a tools sentence and CRO next to conversion count ({sorted(k2b)})")
k2c, _, _ = ats.jd_keywords("Requirements:\n- Our CRO leads the revenue team.\n- Fintech is a fast-moving space.\n", "Analyst")
ok(not any(k.lower() in ("cro", "fintech") for k in k2c), f"B2: CRO without conversion and a domain word outside an experience requirement do not count ({sorted(k2c)})")
# the Soft Skills line: at most 6, supported, never one answered No
kw_soft = {w: "soft" for w in ["analytical", "initiative", "ownership", "communication", "presentation", "leadership", "attention to detail", "negotiation"]}
sl = ats.soft_line(kw_soft, "", {"negotiation"})
ok(len(sl) <= 6 and "negotiation" not in sl and all(x.lower() in ats.SUPPORTED_SOFT for x in sl), f"A2: Soft Skills line at most 6, supported, no 'No' answer ({sl})")
ok(ats.soft_line({"teamwork": "soft"}, "", set()) == [] and ats.soft_line({"teamwork": "soft"}, "Strong teamwork across sales", set()) == ["teamwork"],
   "A2: a soft word counts only when supported (SUPPORTED_SOFT or your files)")
# check_cv's title check
spec2 = importlib.util.spec_from_file_location("check_cv", R / ".claude/skills/tailor-cv/check_cv.py")
cc2 = importlib.util.module_from_spec(spec2); spec2.loader.exec_module(cc2)
cvt = lambda summ: "\\documentclass{article}\n\\begin{document}\n\\section{Summary}\n\\small{" + summ + "}\n\\section{Professional Experience}\n\\end{document}\n"
t_ok = cc2.title_check(cvt("Revenue Operations Analyst candidate with 3 years in B2B SaaS."), "Revenue Operations Analyst (Hybrid), London")
t_bad = cc2.title_check(cvt("Commercial analyst with 3 years in B2B SaaS."), "Revenue Operations Analyst")
t_long = cc2.title_check(cvt("Commercial analyst with 3 years."), "Senior Manager Revenue Operations Strategy and Planning EMEA")
t_line = cc2.title_check("% Title: Business Analyst\n" + cvt("Business Analyst candidate with CRM reporting."), "")
ok(t_ok[1] and not t_ok[2] and t_bad[1] is False and not t_bad[2] and t_long[2].startswith("WARN") and t_line[1] and cc2.title_check(cvt("x"), "") is None,
   f"A1: summary opens with the cleaned title = PASS; otherwise FAIL; over 6 words = WARN; '% Title:' line read ({t_ok[0]})")
# light tailoring written into the skill
sk = (R / ".claude/skills/tailor-cv/SKILL.md").read_text()
ok("Light tailored" in sk and re.search(r"ranks? 11", sk) and "% CV Version" in sk, "A5: SKILL.md has light tailoring for ranks 11-15 (CV Version 'Light tailored', % CV Version line)")

if not shutil.which("pdflatex"):
    print("SKIP pdflatex not installed"); sys.exit(1 if fails else 0)

def build(body, d, name):
    f = pathlib.Path(d) / name
    f.write_text(PRE + body)
    for _ in range(2): subprocess.run(["pdflatex", "-interaction=nonstopmode", "-halt-on-error", f.name], cwd=d, capture_output=True)
    return f.with_suffix(".pdf"), f

with tempfile.TemporaryDirectory() as d:
    pdf, tex = build(BODY, d, "cv.tex")
    (pathlib.Path(d) / "good.txt").write_text(JD_GOOD)
    (pathlib.Path(d) / "bad.txt").write_text(JD_BAD)
    g = ats.check(pdf, pathlib.Path(d) / "good.txt", "Revenue Operations Analyst", tex, sources=d)
    ok(all(p["ok"] for p in g["parsing"]), "fixture CV: every parsing check passes " + str([p["check"] + ": " + p["why"] for p in g["parsing"] if not p["ok"]]))
    ok(g["score"] >= 75 and g["verdict"] == "pass", f"matching job description: {g['score']} ({g['verdict']}), 75 or more")
    b = ats.check(pdf, pathlib.Path(d) / "bad.txt", "Senior Platform Engineer", tex, sources=d)
    ok(b["score"] < 60 and b["verdict"] == "fail", f"mismatched job description: {b['score']} ({b['verdict']}), under 60")
    ok(any(s["class"] == "c" and s["keyword"].lower() == "kubernetes" for s in b["sort"]), "a tool found nowhere is an ASK item, never added")
    q = {k: n for k, c, n in ats.sort_missing(["BI", "Tableau", "customer success", "quota", "Kubernetes"], "cv", "", None)}
    ok(q["Kubernetes"].endswith("do you have Kubernetes?") and q["customer success"].endswith("have you worked in or with customer success?")
       and q["quota"].endswith("have you worked in or with quota?"), "a tool is 'do you have X?', an area of work 'have you worked in or with X?'")
    ok(q["Tableau"].endswith("do you have Tableau (BI)?") and q["BI"] == "asked with Tableau", "BI and a named BI tool in one posting are one question")
    pdf2, tex2 = build(BODY.replace("\\section{Skills}\n", ""), d, "noskills.tex")
    s2 = ats.check(pdf2, pathlib.Path(d) / "good.txt", "Revenue Operations Analyst", tex2, sources=d)
    hp = next(p for p in s2["parsing"] if p["check"].startswith("standard headings"))
    ok(not hp["ok"] and "skills" in hp["why"] and s2["verdict"] == "fail", f"CV without the Skills heading: parsing fails ({hp['why']}), result {s2['verdict']}")
    pdf3, tex3 = build(BODY.replace("{Jun 2022 \\textendash{} Dec 2023}", "{Jun 2022}"), d, "baredate.tex")
    s3 = ats.check(pdf3, pathlib.Path(d) / "good.txt", "Revenue Operations Analyst", tex3, sources=d)
    rp = next(p for p in s3["parsing"] if p["check"].startswith("every role"))
    ok(not rp["ok"] and "date range" in rp["why"] and s3["verdict"] != "pass", f"a role with a bare date: parsing fails ({rp['why']}), result {s3['verdict']}")
    # the four-line role form (title / date / company / location) parses like the two-line one
    four = BODY.replace(r"\role{", r"\rolefour{").replace(r"\rolefour{University", r"\role{University")
    pre4 = PRE.replace(r"\begin{document}", "\\newcommand{\\rolefour}[4]{\\item\\textbf{#1} \\\\ #2 \\\\ \\textit{\\small #3} \\\\ \\textit{\\small #4}}\n\\begin{document}")
    f4 = pathlib.Path(d) / "four.tex"; f4.write_text(pre4 + four)
    for _ in range(2): subprocess.run(["pdflatex", "-interaction=nonstopmode", "-halt-on-error", f4.name], cwd=d, capture_output=True)
    s4 = ats.check(pathlib.Path(d) / "four.pdf", pathlib.Path(d) / "good.txt", "Revenue Operations Analyst", f4, sources=d)
    r2 = next(p for p in g["parsing"] if p["check"].startswith("every role")); r4 = next(p for p in s4["parsing"] if p["check"].startswith("every role"))
    ok(r2["ok"] and r4["ok"] and s4["score"] == g["score"], f"B3: two-line and four-line role forms both parse ({r4['why'] or 'ok'}; scores {g['score']} and {s4['score']})")
    # the ceiling, --plan and the verdict line
    ok("ceiling" in b and b["ceiling"] >= b["score"] and "plan" in b and all("class" in x for x in b["plan"]), f"B4: check() returns ceiling ({b['ceiling']}) >= score ({b['score']}) and the plan")
    pl = ats.plan(pathlib.Path(d) / "good.txt", "Revenue Operations Analyst", sources=d)
    ok(isinstance(pl["ceiling"], int) and pl["plan"] and "soft_line" in pl and "CEILING " in ats.plan_report(pl), f"B4: --plan gives the keyword classes and a CEILING line ({pl['ceiling']})")
    cli = subprocess.run([sys.executable, str(R / ".claude/skills/tailor-cv/ats_check.py"), "--plan", str(pathlib.Path(d) / "good.txt"), "--title", "Revenue Operations Analyst", "--sources", d, "--json"], capture_output=True, text=True)
    import json as _j
    try: cj = _j.loads(cli.stdout)
    except Exception: cj = {}
    ok("ceiling" in cj and "plan" in cj, "B4: --plan --json has ceiling and plan")
    rep = ats.report(b).strip().splitlines()[-1]
    ok(re.match(r"ATS score \d+ \((pass|warn|fail)\), ceiling \d+, missing: ", rep) is not None, f"B5: last line '{rep[:70]}'")
    # rule 2 sort: related work on the CV = reword; in the sources = add; nowhere = ask
    (pathlib.Path(d) / "private/cv/masters").mkdir(parents=True)
    (pathlib.Path(d) / "private/cv/masters/CV_Master_X.tex").write_text("Used Looker Studio for weekly reports.")
    srt = {x[0]: x[1] for x in ats.sort_missing(["account management", "Looker Studio", "Kubernetes"], "Grew 50 accounts as account manager", ats.source_text(pathlib.Path(d)))}
    ok(srt == {"account management": "a", "Looker Studio": "b", "Kubernetes": "c"}, f"missing keywords sorted reword / add / ask ({srt})")
    # answer bank sections 9, 12 and 12b; a "No" line is a gap (d), never a source, never asked again
    (pathlib.Path(d) / "private/Applications").mkdir(parents=True)
    (pathlib.Path(d) / "private/Applications/answer_bank.md").write_text("## 9. Tools\n- Excel\n## 12b. Decisions\n- Jira, Agile, UAT: No. Never claim them.\n- BigQuery / data warehouse querying: Yes (BigQuery).\n## 13. Other\n- Kubernetes")
    rt = pathlib.Path(d)
    srt2 = {x[0]: x[1] for x in ats.sort_missing(["Jira", "BigQuery", "Kubernetes", "outreach"], "cv", ats.source_text(rt), ats.never_claim(rt))}
    ok(srt2 == {"Jira": "d", "BigQuery": "b", "Kubernetes": "c", "outreach": "c"}, f"answer bank 12b: Yes items are sources, No items are gaps, other sections are not read ({srt2})")

print(f"\n{fails} FAILED" if fails else "\nALL PASSED")
sys.exit(1 if fails else 0)
