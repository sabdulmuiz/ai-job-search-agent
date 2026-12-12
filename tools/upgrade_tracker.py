#!/usr/bin/env python3
"""Make a Job Search Tracker workbook ready for the n8n agent.

    python3 tools/upgrade_tracker.py Job_Search_Tracker.xlsx Job_Search_Tracker_agent.xlsx

Your rows, colours, drop-down lists and formulas are kept. What changes:
  - Pipeline, Outreach and Target Companies become Excel tables (PipelineTbl, OutreachTbl, TargetsTbl).
    Rows the agent adds land directly under your last row, and the formula columns fill themselves.
  - Pipeline IDs become fixed numbers. Outreach links to them, and a ROW() formula changes when you sort.
  - The formula rows prepared below your data are cleared, and empty rows stored below each table are removed, with drop-downs
    and colour rules ending at the table's last row (a table carries them onto the rows it adds).
  - The agent's columns are added to the right of Notes, with grey headers.
  - Dashboard and Weekly KPIs formulas point at the tables, so they grow with them.
  - Holds, Runs and Suppression tabs are added.
A tracker that is already upgraded gets the current column names instead (see RENAMED).
The input file is not changed. Needs openpyxl (pip install openpyxl).
"""
import datetime
import json
import re
import sys
from copy import copy
from pathlib import Path

import openpyxl
from openpyxl.styles import PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.filters import AutoFilter
from openpyxl.worksheet.table import Table, TableColumn, TableFormula, TableStyleInfo

SCHEMA = json.loads((Path(__file__).resolve().parent.parent / 'sample-data' / 'workbook_schema.json').read_text())
AGENT_FILL = PatternFill('solid', fgColor='FF5B6B7A')
DATE_FMT = 'dd\\-mmm\\-yy'
WIDTHS = {
    'Fit Score': 9, 'Fit Reason': 44, 'Missing Info': 26, 'Apply Link': 30, 'Job ID': 20, 'Date Source': 24,
    'Found Via': 28, 'Run ID': 19, 'Agent Version': 30, 'LinkedIn Profile': 32, 'Email': 26, 'Email Status': 24, 'Phone': 16,
    'Phone Source': 16, 'Contact Check': 32, 'Contact Source': 32, 'Ask Variant': 8, 'LinkedIn Note (draft)': 55, 'Email / InMail (draft)': 55,
    'Follow-up Sent': 12, 'Follow-up (draft)': 40, 'Next Follow-up': 13, 'Website Domain': 22, 'Domain': 22, 'Job Link': 32, "Contact's LinkedIn": 32, 'Startup': 9, 'Company LinkedIn Name': 22,
    'Last Researched': 13, 'Careers Platform': 16, 'Careers Board': 30, 'Found By': 18, 'LinkedIn Job Link': 12, 'LinkedIn URL': 30, 'Apply By': 11, 'Date': 11, 'Company': 22, 'Role': 30, 'Stage': 15, 'Reason': 90, 'Type': 10, 'Value': 34, 'Added': 11,
}
# agent columns renamed on 6 Nov 2026: old name -> new name (per table)
RENAMED = {
    'outreach': {'LinkedIn': 'LinkedIn Profile', 'Variant': 'Ask Variant', 'Draft Note': 'LinkedIn Note (draft)',
                 'Draft Email': 'Email / InMail (draft)'},
    'targets': {'Hiring Contact': "Contact's LinkedIn", 'LinkedIn Name': 'Company LinkedIn Name', 'Domain': 'Website Domain'},
}
# markets the agent writes (Config pipeline_values.markets): a Market drop-down must list them (added before Other).
# Target Companies leaves out Hong Kong (the agent writes a Market there only for discovery markets).
MARKETS_ADDED = ['UAE', 'Saudi Arabia', 'Qatar', 'Oman', 'Remote', 'Netherlands', 'Ireland', 'UK', 'Pakistan', 'Hong Kong']
# Other drop-down values the agent writes, added to the user's lists (7 Nov 2026: the SALES and PRODUCT tracks)
LIST_VALUES_ADDED = {('pipeline', 'Track'): ['SALES', 'PRODUCT'], ('targets', 'Track Fit'): ['SALES', 'PRODUCT'],
                     ('pipeline', 'CV Version'): ['SALES', 'PRODUCT'],   # every track has its own master CV
                     ('pipeline', 'Status'): ['Expired', 'Not accepting applications'],   # the board check marks a gone posting Expired; 19 Nov 2026: the open check (LinkedIn's wording)
                     ('targets', 'Hires Expats / Sponsors?'): ['Check'],
                     ('outreach', 'Type'): ['Alumni']}                   # alumni contacts (C3)  # the UK sponsor check (Yes, No or Check)
GUIDE_ROWS = [
    ('n8n agent', 'Runs every morning. It researches Target Companies (To research first; Researched, Contacted and Applied '
                  'again after 14 days; Parked never), adds roles that pass the filter to Pipeline as Shortlisted, and drafts '
                  'outreach in Outreach. Nothing is sent: you send, then fill Outreach Date and Date Sent.'),
    ('Agent columns', 'Grey headers to the right of Notes are filled by the agent (fit score and reason, contact checks, drafts, '
                      'run ID). Edit them freely.'),
    ('Holds', 'Every company or role the agent skipped, with the reason.'),
    ('Runs', 'One row per run: what it searched, scored, found and spent.'),
    ('Suppression', 'Companies, domains, people (LinkedIn URL) or emails the agent must never contact.'),
    ('Fit set by me', 'Write "Fit set by me" in a Pipeline row\'s Notes after you change its Fit Score or Tier: the agent then never '
                      'changes them (no re-score, no fix run).'),
    ('Market focus', 'Dashboard, control box "Market Focus" (K3): pick one market and every run (research, job sources, discovery, '
                     'board checks, picks, contacts and drafts) works on that market only; the inbox stays global. Set it back to '
                     '"All markets" to go back. The summary email says when a focus is on.'),
    ('Daily applications target', 'Dashboard, control box "Daily Applications Target" (L3, 1 to 30, default 15): how many roles '
                                  'the agent gets ready each day. The run marks candidates "PICK (n)"; after the planner\'s review they '
                                  'become "APPLY TODAY (n)". The top 10 get a tailored CV, the rest the master send copy.'),
]


def blank(v):
    return v is None or (isinstance(v, str) and v.strip() == '')


def is_formula(v):
    return isinstance(v, str) and v.startswith('=')


def file_formula(ui, table):
    """Excel's typed form '=[@[Applied Date]]+10' -> the file form 'PipelineTbl[[#This Row],[Applied Date]]+10'."""
    s = ui[1:] if ui.startswith('=') else ui
    s = re.sub(r'\[@\[([^\]]+)\]\]', lambda m: f'{table}[[#This Row],[{m.group(1)}]]', s)
    return re.sub(r'\[@([^\[\]]+)\]', lambda m: f'{table}[[#This Row],[{m.group(1)}]]', s)


def last_data_row(ws, ncols):
    last = 1
    for r in range(2, ws.max_row + 1):
        if any(not blank(v) and not is_formula(v) for v in (ws.cell(r, c).value for c in range(1, ncols + 1))):
            last = r
    return last


def style_like(dst, src, fill=None):
    dst.font, dst.border, dst.alignment, dst.protection = copy(src.font), copy(src.border), copy(src.alignment), copy(src.protection)
    dst.fill = fill if fill is not None else PatternFill(fill_type=None)


def make_table(ws, spec, last):
    cols = spec['columns'] + spec['agent_columns']
    last = max(last, 2)                       # a table needs one body row
    ref = f'A1:{get_column_letter(len(cols))}{last}'
    tcols = []
    for i, name in enumerate(cols, start=1):
        calc = spec['calculated'].get(name)
        tcols.append(TableColumn(id=i, name=name, calculatedColumnFormula=TableFormula(attr_text=file_formula(calc, spec['table'])) if calc else None))
    t = Table(displayName=spec['table'], ref=ref, tableColumns=tcols, autoFilter=AutoFilter(ref=ref),
              tableStyleInfo=TableStyleInfo(name='TableStyleLight1', showRowStripes=False, showColumnStripes=False))
    ws.add_table(t)
    return last


def upgrade_sheet(wb, key, prepared_rows):
    spec = SCHEMA[key]
    ws = wb[spec['sheet']]
    if spec['table'] in ws.tables:
        sys.exit(f"{spec['sheet']} already has the table {spec['table']}: this workbook is already upgraded.")
    mine = spec['columns']
    found = [str(ws.cell(1, c).value or '').strip() for c in range(1, len(mine) + 1)]
    if found != mine:
        sys.exit(f"{spec['sheet']}: expected headers {mine}\n  found {found}")
    extra = [str(ws.cell(1, c).value or '').strip() for c in range(len(mine) + 1, len(mine) + 4)]
    if any(extra):
        sys.exit(f"{spec['sheet']}: there are columns to the right of {mine[-1]} ({extra}); move them before upgrading.")
    last = last_data_row(ws, len(mine))
    calc_cols = {mine.index(n) + 1: n for n in spec['calculated'] if n in mine}
    # Pipeline IDs: fixed numbers (the ROW()-1 values they show today)
    if key == 'pipeline':
        for r in range(2, last + 1):
            v = ws.cell(r, 1).value
            if is_formula(v) or blank(v):
                ws.cell(r, 1).value = (r - 1) if not blank(ws.cell(r, 3).value) else None
    for r in range(2, ws.max_row + 1):
        for c in range(1, len(mine) + 1):
            v = ws.cell(r, c).value
            if r > last:
                if is_formula(v):
                    ws.cell(r, c).value = None   # prepared formula rows: the table fills formulas itself
            elif c in calc_cols:
                ws.cell(r, c).value = '=' + file_formula(spec['calculated'][calc_cols[c]], spec['table'])
    # agent columns: grey headers, plain cells
    head = ws.cell(1, len(mine))
    plain = ws.cell(2, 1)
    for i, name in enumerate(spec['agent_columns'], start=len(mine) + 1):
        h = ws.cell(1, i, name)
        style_like(h, head, copy(AGENT_FILL))
        ws.column_dimensions[get_column_letter(i)].width = WIDTHS.get(name, 16)
        for r in range(2, last + 1):   # table rows only; the table carries the format onto new rows
            style_like(ws.cell(r, i), plain)
            if name in spec['date_columns']:
                ws.cell(r, i).number_format = DATE_FMT
    ws.auto_filter.ref = None                  # a sheet filter cannot overlap a table; the table has its own
    make_table(ws, spec, last)
    return last


def _clip(sqref, last):
    """'E2:E501 G2:G2000' -> 'E2:E<last> G2:G<last>'; ranges wholly below the table go."""
    out = []
    for part in str(sqref).split():
        m = re.fullmatch(r'([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?', part)
        if not m:
            out.append(part); continue
        c1, r1, c2, r2 = m.group(1), int(m.group(2)), m.group(3) or m.group(1), int(m.group(4) or m.group(2))
        if r1 > last:
            continue
        r2 = min(r2, last)
        out.append(f'{c1}{r1}' if (c1, r1) == (c2, r2) else f'{c1}{r1}:{c2}{r2}')
    return ' '.join(out)


def tidy_below_tables(wb):
    """6 Dec 2026 (item 21): format the table rows only. On each agent sheet, empty rows stored below the table (formatted or
    sized rows a tracker prepared to row 500 or 2000) are removed, and drop-downs and colour rules end at the table's last row:
    Excel carries them onto each row a table grows by, so nothing is lost. A value below a table stops the script."""
    from openpyxl.formatting.formatting import ConditionalFormattingList
    done = []
    for key in ('pipeline', 'outreach', 'targets', 'holds', 'runs', 'suppression'):
        spec = SCHEMA[key]
        if spec['sheet'] not in wb.sheetnames:
            continue
        ws = wb[spec['sheet']]
        t = ws.tables.get(spec['table'])
        if t is None:
            continue
        last = int(re.search(r'(\d+)$', t.ref).group(1))
        vals = [c.coordinate for row in ws.iter_rows(min_row=last + 1) for c in row if c.value not in (None, '')]
        if vals:
            sys.exit(f"{spec['sheet']}: values below the table ({', '.join(vals[:10])}); move them into the table or clear them first.")
        below = max(ws.max_row, max(ws.row_dimensions.keys() or [0])) - last
        if below > 0:
            ws.delete_rows(last + 1, below)
            for r in [r for r in list(ws.row_dimensions.keys()) if r > last]:
                del ws.row_dimensions[r]
        for dv in list(ws.data_validations.dataValidation):
            s = _clip(dv.sqref, last)
            if s:
                dv.sqref = openpyxl.worksheet.cell_range.MultiCellRange(s)
            else:
                ws.data_validations.dataValidation.remove(dv)
        old, ws.conditional_formatting = ws.conditional_formatting, ConditionalFormattingList()
        for cf in old:
            s = _clip(str(cf.sqref), last)
            if s:
                for rule in cf.rules:
                    ws.conditional_formatting.add(s, rule)
        if below > 0:
            done.append(f"{spec['sheet']} {below} empty rows")
    return done


def convert_formulas(wb):
    """Pipeline!$O$2:$O$501 -> PipelineTbl[Status], so dashboard counts grow with the tables."""
    maps = {}
    for key in ('pipeline', 'outreach'):
        spec = SCHEMA[key]
        maps[spec['sheet']] = (spec['table'], {get_column_letter(i): n for i, n in enumerate(spec['columns'], start=1)})
    pat = re.compile(r"'?(Pipeline|Outreach)'?!\$([A-Z]{1,3})\$2:\$\2\$\d+")
    changed = 0
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                v = cell.value
                if not is_formula(v) or not pat.search(v):
                    continue
                cell.value = pat.sub(lambda m: f"{maps[m.group(1)][0]}[{maps[m.group(1)][1][m.group(2)]}]", v)
                changed += 1
    left = [f'{ws.title}!{c.coordinate}' for ws in wb.worksheets for row in ws.iter_rows() for c in row
            if is_formula(c.value) and re.search(r"(Pipeline|Outreach)'?!", c.value)]
    if left:
        sys.exit('These formulas still use cell ranges on Pipeline/Outreach; convert them by hand: ' + ', '.join(left[:20]))
    return changed


def add_log_sheet(wb, key, seed, header_src, validations=None):
    spec = SCHEMA[key]
    if spec['sheet'] in wb.sheetnames:
        sys.exit(f"The workbook already has a {spec['sheet']} tab.")
    ws = wb.create_sheet(spec['sheet'])
    for i, name in enumerate(spec['columns'], start=1):
        style_like(ws.cell(1, i, name), header_src, copy(header_src.fill))
        ws.column_dimensions[get_column_letter(i)].width = WIDTHS.get(name, 14 if key != 'runs' else 13)
    for i, name in enumerate(spec['columns'], start=1):
        c = ws.cell(2, i, seed.get(name, ''))
        if name in spec['date_columns']:
            c.number_format = DATE_FMT
    ws.freeze_panes = 'A2'
    for col, options in (validations or {}).items():
        letter = get_column_letter(spec['columns'].index(col) + 1)
        dv = DataValidation(type='list', formula1=f'"{options}"', allow_blank=True, showErrorMessage=False)
        dv.add(f'{letter}2:{letter}2')   # the table row only; Excel extends it as the table grows
        ws.add_data_validation(dv)
    make_table(ws, spec, 2)


def update_guide(wb):
    if 'Guide' not in wb.sheetnames:
        return
    ws = wb['Guide']
    for r in range(1, ws.max_row + 1):        # IDs are fixed numbers now
        v = ws.cell(r, 2).value
        if isinstance(v, str) and v.startswith('Yellow cells are inputs'):
            ws.cell(r, 2).value = ('Yellow cells are inputs. White cells are formulas or filled by the agent. Pipeline ID is a '
                                   'fixed number (Outreach links to it): for a row you add by hand, type the next number.')
    label, text = ws.cell(3, 1), ws.cell(3, 2)
    r = ws.max_row + 2
    for a, b in GUIDE_ROWS:
        style_like(ws.cell(r, 1, a), label, copy(label.fill))
        style_like(ws.cell(r, 2, b), text, copy(text.fill))
        r += 1


def add_guide_rows(wb):
    """An upgraded tracker: Guide rows it does not have yet (by their label in column A), added at the end."""
    if 'Guide' not in wb.sheetnames:
        return []
    ws = wb['Guide']
    have = {str(ws.cell(r, 1).value or '').strip() for r in range(1, ws.max_row + 1)}
    label, text = ws.cell(3, 1), ws.cell(3, 2)
    r, done = ws.max_row + 1, []
    for a, b in GUIDE_ROWS:
        if a in have:
            continue
        style_like(ws.cell(r, 1, a), label, copy(label.fill))
        style_like(ws.cell(r, 2, b), text, copy(text.fill))
        done.append(a)
        r += 1
    return done


def rename_columns(wb):
    """An upgraded tracker: rename the agent columns that have an old name (header cell and table column)."""
    done = []
    for key, names in RENAMED.items():
        spec = SCHEMA[key]
        ws = wb[spec['sheet']]
        t = ws.tables.get(spec['table'])
        if t is None:
            continue
        for col in t.tableColumns:
            if col.name in names:
                done.append(f"{spec['sheet']}: {col.name} -> {names[col.name]}")
                col.name = names[col.name]
        for c in range(1, ws.max_column + 1):
            v = ws.cell(1, c).value
            if isinstance(v, str) and v.strip() in names:
                ws.cell(1, c).value = names[v.strip()]
    return done


def add_log_columns(wb):
    """Pipeline, Outreach, Holds, Runs, Suppression and Target Companies: columns the schema has gained since the tracker was
    upgraded (added at the end; Pipeline and Target Companies agent columns get the grey agent header). A calculated column
    (Batch C: Pipeline's LinkedIn Job Link) gets its formula in every row, the same in each, so Excel fills new rows with it."""
    done = []
    for key in ('pipeline', 'outreach', 'holds', 'runs', 'suppression', 'targets'):
        spec = SCHEMA[key]
        if spec['sheet'] not in wb.sheetnames:
            continue
        ws = wb[spec['sheet']]
        t = ws.tables.get(spec['table'])
        if t is None:
            continue
        have = [c.name for c in t.tableColumns]
        start, end = t.ref.split(':')
        last_row = int(re.sub(r'[A-Z]+', '', end))
        for name in [c for c in spec['columns'] + spec.get('agent_columns', []) if c not in have]:
            col = len(t.tableColumns) + 1
            style_like(ws.cell(1, col, name), ws.cell(1, col - 1), copy(AGENT_FILL) if key in ('targets', 'pipeline') and name in spec.get('agent_columns', []) else copy(ws.cell(1, col - 1).fill))
            ws.column_dimensions[get_column_letter(col)].width = WIDTHS.get(name, 13)
            calc = spec.get('calculated', {}).get(name)
            t.tableColumns.append(TableColumn(id=col, name=name, calculatedColumnFormula=TableFormula(attr_text=file_formula(calc, spec['table'])) if calc else None))
            if calc:
                for r in range(2, last_row + 1):
                    ws.cell(r, col).value = '=' + file_formula(calc, spec['table'])
            done.append(f"{spec['sheet']}: {name}")
        new_ref = f"{start}:{get_column_letter(len(t.tableColumns))}{last_row}"
        t.ref = new_ref
        t.autoFilter.ref = new_ref
    return done


def add_markets(wb):
    """Market drop-downs on Pipeline, Outreach and Target Companies: add the markets in MARKETS_ADDED."""
    done = []
    for key in ('pipeline', 'outreach', 'targets'):
        spec = SCHEMA[key]
        ws = wb[spec['sheet']]
        letter = get_column_letter(spec['columns'].index('Market') + 1)
        for dv in ws.data_validations.dataValidation:
            f = dv.formula1 or ''
            if dv.type != 'list' or not f.startswith('"') or not any(str(r).startswith(letter) for r in dv.sqref.ranges):
                continue
            items = f.strip('"').split(',')
            for m in MARKETS_ADDED if key != 'targets' else [x for x in MARKETS_ADDED if x != 'Hong Kong']:
                if m not in items:
                    items.insert(items.index('Other') if 'Other' in items else len(items), m)
                    done.append(f"{spec['sheet']}: {m}")
            dv.formula1 = '"' + ','.join(items) + '"'
    return done


def add_list_values(wb):
    """Track, CV Version and Status (Pipeline) and Track Fit (Target Companies) drop-downs: add the values in LIST_VALUES_ADDED."""
    done = []
    for (key, col), values in LIST_VALUES_ADDED.items():
        spec = SCHEMA[key]
        ws = wb[spec['sheet']]
        cols = spec['columns'] + spec.get('agent_columns', [])
        if col not in cols:
            continue
        letter = get_column_letter(cols.index(col) + 1)
        for dv in ws.data_validations.dataValidation:
            f = dv.formula1 or ''
            if dv.type != 'list' or not f.startswith('"') or not any(str(r).startswith(letter) for r in dv.sqref.ranges):
                continue
            items = f.strip('"').split(',')
            for v in values:
                if v not in items:
                    items.insert(items.index('Multiple') if 'Multiple' in items else items.index('Tailored') if 'Tailored' in items else len(items), v)
                    done.append(f"{spec['sheet']} {col}: {v}")
            dv.formula1 = '"' + ','.join(items) + '"'
    return done


def add_control(wb):
    """Dashboard: the agent's control table (Agent On / Paused), one row, for the Run and Pause buttons."""
    spec = SCHEMA['control']
    if spec['sheet'] not in wb.sheetnames:
        return ''
    ws = wb[spec['sheet']]
    if spec['table'] in ws.tables:
        return extend_control(ws, spec)
    anchor = ws[spec['anchor']]
    r, c = anchor.row, anchor.column
    n = len(spec['columns'])
    used = [ws.cell(rr, cc).coordinate for rr in range(r - 1, r + 2) for cc in range(c, c + n) if not blank(ws.cell(rr, cc).value)]
    if used:
        sys.exit(f"Dashboard: cells {', '.join(used)} are in use; move them or change 'anchor' for the control table in the schema.")
    head = ws.cell(1, 1)
    style_like(ws.cell(r - 1, c, 'AGENT CONTROL'), head, copy(head.fill))
    today = datetime.datetime.combine(datetime.date.today(), datetime.time())
    for i, name in enumerate(spec['columns']):
        style_like(ws.cell(r, c + i, name), head, copy(AGENT_FILL))
        ws.column_dimensions[get_column_letter(c + i)].width = 14
        v = {**spec.get('defaults', {}), 'Changed': today, 'Changed By': 'setup', 'As Of': today}.get(name)
        cell = ws.cell(r + 1, c + i, v)
        if name in spec['date_columns']:
            cell.number_format = DATE_FMT
    ref = f'{get_column_letter(c)}{r}:{get_column_letter(c + n - 1)}{r + 1}'
    ws.add_table(Table(displayName=spec['table'], ref=ref, tableColumns=[TableColumn(id=i + 1, name=x) for i, x in enumerate(spec['columns'])],
                       autoFilter=AutoFilter(ref=ref), tableStyleInfo=TableStyleInfo(name='TableStyleLight1', showRowStripes=False)))
    dv = DataValidation(type='list', formula1='"' + ','.join(spec['values']['Agent']) + '"', allow_blank=False, showErrorMessage=True)
    dv.add(f'{get_column_letter(c)}{r + 1}')
    ws.add_data_validation(dv)
    control_validations(ws, spec, c, r)
    return ref


def control_validations(ws, spec, c, r):
    """2 Dec 2026: the Market Focus drop-down and the Daily Applications Target (a whole number, 1 to 30)."""
    cols = spec['columns']
    if 'Market Focus' in cols:
        dv = DataValidation(type='list', formula1='"' + ','.join(spec['values']['Market Focus']) + '"', allow_blank=True, showErrorMessage=True)
        dv.add(f"{get_column_letter(c + cols.index('Market Focus'))}{r + 1}")
        ws.add_data_validation(dv)
    if 'Daily Applications Target' in cols:
        dv = DataValidation(type='whole', operator='between', formula1='1', formula2='30', allow_blank=True, showErrorMessage=True)
        dv.add(f"{get_column_letter(c + cols.index('Daily Applications Target'))}{r + 1}")
        ws.add_data_validation(dv)


def extend_control(ws, spec):
    """2 Dec 2026: a control table made before Market Focus and Daily Applications Target gets them on its right, with their
    defaults (All markets, 15) and validations. The cells to the right must be empty."""
    t = ws.tables[spec['table']]
    have = [x.name for x in t.tableColumns]
    add = [x for x in spec['columns'] if x not in have]
    if not add:
        return ''
    start, end = t.ref.split(':')
    c0 = openpyxl.utils.cell.column_index_from_string(re.sub(r'\d+', '', start))
    r = int(re.sub(r'[A-Z]+', '', start))
    last = c0 + len(have) - 1
    used = [ws.cell(rr, last + 1 + i).coordinate for rr in (r, r + 1) for i in range(len(add)) if not blank(ws.cell(rr, last + 1 + i).value)]
    if used:
        sys.exit(f"Dashboard: cells {', '.join(used)} are in use; the control table needs them for {', '.join(add)}.")
    for i, name in enumerate(add):
        col = last + 1 + i
        style_like(ws.cell(r, col, name), ws.cell(r, last), copy(ws.cell(r, last).fill))
        ws.column_dimensions[get_column_letter(col)].width = 16
        cell = ws.cell(r + 1, col, datetime.datetime.combine(datetime.date.today(), datetime.time()) if name == 'As Of' else spec.get('defaults', {}).get(name))
        if name in spec['date_columns']:
            cell.number_format = DATE_FMT
        t.tableColumns.append(TableColumn(id=len(t.tableColumns) + 1, name=name))
    t.ref = f'{start}:{get_column_letter(last + len(add))}{r + 1}'
    t.autoFilter.ref = t.ref
    control_validations(ws, {**spec, 'columns': [x.name for x in t.tableColumns]}, c0, r)
    return t.ref



# ---------- views (14 Nov 2026): the LinkedIn Queue sheet and the Dashboard's THIS WEEK and ASK TEST blocks ----------
# The same formulas are written to the OneDrive workbooks through Graph. Here they are stored the way Excel saves them:
# newer functions carry _xlfn., LET names _xlpm., and each cell is a dynamic array formula (cm="1", xl/metadata.xml).
KPI = "'Weekly KPIs'!"
WK = f"XMATCH(TODAY(),{KPI}A2:A100,-1)"
_KIND = 'IF($L{r}="Recruiter",t="Recruiter",ISNUMBER(MATCH(t,{{"Hiring manager","Hiring team"}},0)))'
_REPLY = ('(((OutreachTbl[Replied?]="Yes")+ISNUMBER(MATCH(OutreachTbl[Outcome],{"Positive reply","Not hiring now","Referred me",'
          '"Call booked","Interview","Rejected"},0)))>0)')
DASH_VIEWS = {
    'L13': 'THIS WEEK', 'L14': 'Week starting', 'M14': f'=IFERROR(INDEX({KPI}A2:A100,{WK}),"")',
    'L15': 'Phase', 'M15': f'=IFERROR(INDEX({KPI}B2:B100,{WK}),"")',
    'L16': 'Applications', 'M16': f'=IFERROR(LET(i,{WK},INDEX({KPI}D2:D100,i)&" of "&INDEX({KPI}C2:C100,i)),"")',
    'L17': 'Outreach sent', 'M17': f'=IFERROR(LET(i,{WK},INDEX({KPI}F2:F100,i)&" of "&INDEX({KPI}E2:E100,i)),"")',
    'L18': 'Pace',
    'M18': (f'=IFERROR(LET(i,{WK},w,INDEX({KPI}A2:A100,i),ta,INDEX({KPI}C2:C100,i),aa,INDEX({KPI}D2:D100,i),to,INDEX({KPI}E2:E100,i),'
            f'ao,INDEX({KPI}F2:F100,i),d,TODAY()-w+1,ea,ROUNDUP(ta*d/7,0),eo,ROUNDUP(to*d/7,0),'
            'IF(d>7,"No week planned for today: add one in Weekly KPIs",IF(ta+to=0,"Pause week (target 0)",IF(AND(aa>=ea,ao>=eo),"On pace",'
            '"Behind: "&MAX(0,ea-aa)&" applications and "&MAX(0,eo-ao)&" outreach short of today\'s pace")))),"")'),
    'L19': 'Left this week',
    'M19': f'=IFERROR(LET(i,{WK},"Applications "&MAX(0,INDEX({KPI}C2:C100,i)-INDEX({KPI}D2:D100,i))&", outreach "&MAX(0,INDEX({KPI}E2:E100,i)-INDEX({KPI}F2:F100,i))),"")',
    'L20': 'ASK TEST BY CONTACT TYPE (SENT 7+ DAYS AGO)',
    'L21': 'Contact type', 'M21': 'Variant', 'N21': 'Sent', 'O21': 'Replies', 'P21': 'Reply rate',
    'L26': ('=IF(MIN(N22:N25)<20,"Not enough yet: 20 notes per variant sent 7+ days ago decide it ("&MIN(N22:N25)&" so far)",'
            '"Hiring manager: variant "&IF(P22>=P23,1,2)&" leads by "&TEXT(ABS(P22-P23),"0%")&". Recruiter: variant "&IF(P24>=P25,1,2)&" leads by "&TEXT(ABS(P24-P25),"0%")&".")'),
}
for _r, (_t, _v) in zip(range(22, 26), [('Hiring manager', 1), ('Hiring manager', 2), ('Recruiter', 1), ('Recruiter', 2)]):
    _k = _KIND.format(r=_r)
    _base = f'LET(s,OutreachTbl[Date Sent],t,OutreachTbl[Type],k,{_k},SUM(ISNUMBER(s)*(s<=TODAY()-7)*k*(OutreachTbl[Ask Variant]&""=$M{_r}&"")'
    DASH_VIEWS.update({f'L{_r}': _t, f'M{_r}': _v, f'N{_r}': f'={_base}))', f'O{_r}': f'={_base}*{_REPLY}))', f'P{_r}': f'=IF(N{_r}=0,"",O{_r}/N{_r})'})
QUEUE_VIEWS = {
    'A1': 'LINKEDIN QUEUE', 'A2': "Drafts not sent yet, Tier A first. Paste the note, then put the date in Outreach's Date Sent.",
    'J1': 'FOLLOW-UPS TO SEND', 'J2': "Follow-up drafts the agent wrote. Send, then put the date in Outreach's Follow-up Sent.",
    'P1': 'FIND ALUMNI', 'P2': "Tier A companies where the agent's search found no alumni (last 14 days). Look on LinkedIn's alumni page, then add them to Outreach as Type Alumni.",
    # Helper spills in hidden columns T:AK do the filtering and sorting. The visible cells A4:R103 are one plain formula
    # each, so every Profile, Job and alumni link is its own HYPERLINK on its own Outreach row: Excel does not make links
    # inside a spilled range clickable (14 Nov 2026). "Not sending" or "Don't send" in Notes keeps a draft out.
    'T4': ('=LET(pid,OutreachTbl[Linked Pipeline ID],nt,OutreachTbl[LinkedIn Note (draft)],sent,OutreachTbl[Date Sent],im,OutreachTbl[Email / InMail (draft)],'
           'tier,IFERROR(XLOOKUP(pid,PipelineTbl[ID],PipelineTbl[Tier]),""),role,IFERROR(XLOOKUP(pid,PipelineTbl[ID],PipelineTbl[Role]),""),'
           'job,IFERROR(XLOOKUP(pid,PipelineTbl[ID],PipelineTbl[Job Link]),""),st,IFERROR(XLOOKUP(pid,PipelineTbl[ID],PipelineTbl[Status]),""),'
           'keep,(nt<>"")*(sent="")*ISERROR(SEARCH("Not sending",OutreachTbl[Notes]))*ISERROR(SEARCH("Don\'t send",OutreachTbl[Notes]))*ISNA(MATCH(st,{"Rejected","Ghosted","Withdrawn","Expired","Not accepting applications"},0)),'
           'IF(SUM(keep)=0,"Nothing to send",SORTBY(FILTER(HSTACK(tier,OutreachTbl[Company],role,OutreachTbl[Name],OutreachTbl[LinkedIn Profile]&"",job&"",nt,'
           'IF(LEFT(im,6)="InMail","InMail draft in Outreach","")),keep),FILTER(tier,keep),1,FILTER(OutreachTbl[Company],keep),1)))'),
    'AC4': ('=LET(fu,OutreachTbl[Follow-up (draft)],keep,(fu<>"")*(OutreachTbl[Follow-up Sent]=""),'
            'IF(SUM(keep)=0,"No follow-ups due",FILTER(HSTACK(OutreachTbl[Company],OutreachTbl[Name],OutreachTbl[LinkedIn Profile]&"",OutreachTbl[Date Sent],fu),keep)))'),
    'AI4': ('=LET(k,(HoldsTbl[Stage]="alumni")*(LEFT(HoldsTbl[Reason],15)="No alumni found")*(HoldsTbl[Date]>=TODAY()-14),'
            'IF(SUM(k)=0,"Nothing to look up",FILTER(HSTACK(HoldsTbl[Company],HoldsTbl[Role],HoldsTbl[Job Link]&""),k)))'),
}
for _c, _h in zip('ABCDEFGH', ['Tier', 'Company', 'Role', 'Contact', 'Profile', 'Job', 'Note to paste', 'InMail']):
    QUEUE_VIEWS[_c + '3'] = _h
for _c, _h in zip('JKLMN', ['Company', 'Contact', 'Profile', 'Sent on', 'Follow-up to paste']):
    QUEUE_VIEWS[_c + '3'] = _h
for _c, _h in zip('PQR', ['Company', 'Role', 'LinkedIn']):
    QUEUE_VIEWS[_c + '3'] = _h
QUEUE_ROWS = range(4, 104)
QUEUE_HELPER_COLS = ('T', 'AK')     # hidden

# FIND CONTACT, Tier A Pipeline rows that are still open and have no contact. The link is a LinkedIn
# people search (company and the role's team words) that you open in your own browser; the agent never opens it.
# Visible AM:AQ, one formula per row; the helper spill is in hidden AS:AW.
FIND_TEAM = 'SWITCH(PipelineTbl[Track],"GTM","revenue operations","BA","analytics","STRAT","strategy","PRODUCT","product","SALES","sales","")'
FIND_VIEWS = {
    'AM1': 'FIND CONTACT', 'AM2': "Tier A roles with no contact. Search LinkedIn for the team, then add the person to Outreach.",
    'AS4': ('=LET(tier,PipelineTbl[Tier],cn,PipelineTbl[Contact Name],st,PipelineTbl[Status],'
            'keep,(tier="A")*(cn="")*ISNA(MATCH(st,{"Rejected","Ghosted","Withdrawn","Expired","Not accepting applications","Offer"},0)),'
            'q,SUBSTITUTE(SUBSTITUTE(TRIM(PipelineTbl[Company]&" "&' + FIND_TEAM + '),"&","%26")," ","%20"),'
            'IF(SUM(keep)=0,"Nobody to find",FILTER(HSTACK(PipelineTbl[ID],PipelineTbl[Company],PipelineTbl[Role],PipelineTbl[Market],'
            '"https://www.linkedin.com/search/results/people/?keywords="&q),keep)))'),
}
for _c, _h in zip(['AM', 'AN', 'AO', 'AP', 'AQ'], ['ID', 'Company', 'Role', 'Market', 'LinkedIn']):
    FIND_VIEWS[_c + '3'] = _h
FIND_HELPER_COLS = ('AS', 'AW')     # hidden
FIND_WIDTHS = {'AL': 2, 'AM': 6, 'AN': 18, 'AO': 26, 'AP': 10, 'AQ': 14}


def find_cells(r):
    show = lambda h: f'=IF({h}{r}="","",{h}{r})'
    return {f'AM{r}': show('AS'), f'AN{r}': show('AT'), f'AO{r}': show('AU'), f'AP{r}': show('AV'),
            f'AQ{r}': f'=IF(AW{r}="","",HYPERLINK(AW{r},"Find contact"))'}


def queue_cells(r):
    """The visible LinkedIn Queue cells of row r: each shows its helper cell, and a link column is its own HYPERLINK."""
    show = lambda h: f'=IF({h}{r}="","",{h}{r})'
    link = lambda h, text: f'=IF({h}{r}="","",HYPERLINK({h}{r},"{text}"))'
    return {f'A{r}': show('T'), f'B{r}': show('U'), f'C{r}': show('V'), f'D{r}': show('W'), f'E{r}': link('X', 'Open profile'),
            f'F{r}': link('Y', 'Open job'), f'G{r}': show('Z'), f'H{r}': show('AA'),
            f'J{r}': show('AC'), f'K{r}': show('AD'), f'L{r}': link('AE', 'Open profile'), f'M{r}': show('AF'), f'N{r}': show('AG'),
            f'P{r}': show('AI'), f'Q{r}': show('AJ'), f'R{r}': link('AK', 'Find alumni')}


QUEUE_WIDTHS = {'A': 6, 'B': 18, 'C': 22, 'D': 17, 'E': 12, 'F': 10, 'G': 48, 'H': 18, 'I': 2, 'J': 18, 'K': 17, 'L': 12, 'M': 10, 'N': 48, 'O': 2, 'P': 18, 'Q': 22, 'R': 12}
_XLFN = ['XLOOKUP', 'XMATCH', 'SORTBY', 'HSTACK', 'LET', 'TEXTJOIN', 'SWITCH']


def _stored(f):
    """An Excel formula in the form Excel writes it to the file: _xlfn. for newer functions, _xlpm. for LET names."""
    out, i = [], 0
    for part in re.split(r'("[^"]*"|\[[^\]]*\]|\'[^\']*\')', f):
        if not part or part[0] in '"[\'':
            out.append(part)
            continue
        part = re.sub(r'\bFILTER\(', '_xlfn._xlws.FILTER(', part)
        part = re.sub(r'\b(' + '|'.join(_XLFN) + r')\(', r'_xlfn.\1(', part)
        part = re.sub(r'(?<![\w.$])([a-z][a-z0-9]*)\b(?!\()', r'_xlpm.\1', part)
        out.append(part)
    return ''.join(out)


# ---------- Weekly KPIs split: application notes, referral asks and follow-ups counted apart ----------
# Counted from Outreach Type and Date Sent: Alumni... = referral asks, Follow-up = follow-ups, anything else = application notes;
# a follow-up logged on its row (Follow-up Sent) counts as a follow-up too. Targets: Applications (C) and Application notes (E)
# stay; Referral asks (K) is new; Follow-ups (M) is a count only. The same cells are written to the OneDrive workbooks through Graph.
_WEEK = 'OutreachTbl[Date Sent],">="&A{r},OutreachTbl[Date Sent],"<"&A{r}+7'
KPI_SPLIT_HEAD = {'E1': 'Target Application Notes', 'F1': 'Actual Application Notes', 'K1': 'Target Referral Asks', 'L1': 'Actual Referral Asks', 'M1': 'Follow-ups'}
def kpi_split_row(r):
    w = _WEEK.format(r=r)
    return {f'F{r}': f'=COUNTIFS({w},OutreachTbl[Type],"<>Alumni*",OutreachTbl[Type],"<>Follow-up")',
            f'L{r}': f'=COUNTIFS({w},OutreachTbl[Type],"Alumni*")',
            f'M{r}': f'=COUNTIFS({w},OutreachTbl[Type],"Follow-up")+COUNTIFS(OutreachTbl[Follow-up Sent],">="&A{r},OutreachTbl[Follow-up Sent],"<"&A{r}+7)',
            f'I{r}': f'=IF(F{r}+L{r}=0,"",G{r}/(F{r}+L{r}))'}
DASH_SPLIT = {
    'L17': 'Application notes',
    'N16': 'Referral asks', 'O16': f'=IFERROR(LET(i,{WK},INDEX({KPI}L2:L100,i)&" of "&INDEX({KPI}K2:K100,i)),"")',
    'N17': 'Follow-ups', 'O17': f'=IFERROR(INDEX({KPI}M2:M100,{WK}),"")',
    'M18': (f'=IFERROR(LET(i,{WK},w,INDEX({KPI}A2:A100,i),ta,INDEX({KPI}C2:C100,i),aa,INDEX({KPI}D2:D100,i),to,INDEX({KPI}E2:E100,i),'
            f'ao,INDEX({KPI}F2:F100,i),tr,N(INDEX({KPI}K2:K100,i)),ar,N(INDEX({KPI}L2:L100,i)),d,TODAY()-w+1,ea,ROUNDUP(ta*d/7,0),eo,ROUNDUP(to*d/7,0),er,ROUNDUP(tr*d/7,0),'
            'IF(d>7,"No week planned for today: add one in Weekly KPIs",IF(ta+to+tr=0,"Pause week (target 0)",IF(AND(aa>=ea,ao>=eo,ar>=er),"On pace",'
            '"Behind: "&MAX(0,ea-aa)&" applications, "&MAX(0,eo-ao)&" notes and "&MAX(0,er-ar)&" referral asks short of today\'s pace")))),"")'),
    'M19': (f'=IFERROR(LET(i,{WK},"Applications "&MAX(0,INDEX({KPI}C2:C100,i)-INDEX({KPI}D2:D100,i))&", notes "&MAX(0,INDEX({KPI}E2:E100,i)-INDEX({KPI}F2:F100,i))'
            f'&", referral asks "&MAX(0,N(INDEX({KPI}K2:K100,i))-N(INDEX({KPI}L2:L100,i)))),"")'),
}
def kpi_referral_target(apps_target):
    """The template's Referral asks target: a third of the week's applications (0 in a pause week). Your own tracker's
    targets are set by hand (Weekly KPIs column K)."""
    try:
        return 0 if not apps_target else max(1, round(float(apps_target) / 3))
    except (TypeError, ValueError):
        return 0


AS_OF = 'ControlTbl[As Of]'


def as_of_formulas(wb):
    """6 Dec 2026 (item 22): every TODAY() in a formula becomes ControlTbl[As Of], the date the run and the local links write
    each day, so opening the workbook does not recalculate every cell. Table calculated columns too. Returns the count."""
    n = 0
    if SCHEMA['control']['table'] not in wb[SCHEMA['control']['sheet']].tables:
        return 0
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for c in row:
                v = c.value
                if hasattr(v, 'text') and isinstance(v.text, str) and 'TODAY()' in v.text:
                    v.text = v.text.replace('TODAY()', AS_OF); n += 1
                elif isinstance(v, str) and v.startswith('=') and 'TODAY()' in v:
                    c.value = v.replace('TODAY()', AS_OF); n += 1
        for t in ws.tables.values():
            for col in t.tableColumns:
                f = col.calculatedColumnFormula
                text = getattr(f, 'attr_text', None) if f is not None and not isinstance(f, str) else f
                if text and 'TODAY()' in text:
                    col.calculatedColumnFormula = TableFormula(attr_text=text.replace('TODAY()', AS_OF)); n += 1
    return n


def queue_to_values(ws):
    """6 Dec 2026 (item 22): the LinkedIn Queue holds values the run writes each morning (one row per draft, each link its own
    HYPERLINK with the address written out). The formulas below the headings (rows 4 on) and the hidden helper spills go."""
    n = 0
    for row in ws.iter_rows(min_row=4):
        for c in row:
            v = c.value
            if hasattr(v, 'text') or (isinstance(v, str) and v.startswith('=')):
                c.value = None; n += 1
    return n


UK_OPEN = '{"Shortlisted","Applied","Outreach Sent","Replied","Screening","Interview 1","Interview 2+","Case / Task","Offer"}'


def uk_dash_cells():
    """12 Dec 2026 (UK job codes): Dashboard R13:S27, the open UK Pipeline rows by UK Skill Level and by UK Lane (formulas over the
    tables only; open = the statuses before a close)."""
    cnt = lambda col, ref: f'=SUM(COUNTIFS(PipelineTbl[Market],"UK",PipelineTbl[{col}],{ref},PipelineTbl[Status],{UK_OPEN}))'
    cells = {'R13': 'OPEN UK ROWS BY JOB CODE', 'R14': 'UK Skill Level', 'S14': 'Open rows'}
    for i, v in enumerate(SCHEMA['pipeline']['uk_skill_levels']):
        cells[f'R{15 + i}'], cells[f'S{15 + i}'] = v, cnt('UK Skill Level', f'R{15 + i}')
    cells['R19'] = 'No label yet'
    cells['S19'] = f'=SUM(COUNTIFS(PipelineTbl[Market],"UK",PipelineTbl[UK Skill Level],"",PipelineTbl[Status],{UK_OPEN}))'
    cells['R21'], cells['S21'] = 'UK Lane', 'Open rows'
    for i, v in enumerate(SCHEMA['pipeline']['uk_lanes']):
        cells[f'R{22 + i}'], cells[f'S{22 + i}'] = v, cnt('UK Lane', f'R{22 + i}')
    return cells


def add_uk_job_code(wb):
    """12 Dec 2026 (UK job codes): the drop-downs on Pipeline's UK Skill Level and UK Lane (table rows only) and the Dashboard
    counts (R13:S26), when they are not there yet. The five columns themselves come from the schema (add_log_columns)."""
    from openpyxl.styles import Font
    done = []
    spec = SCHEMA['pipeline']
    ws = wb[spec['sheet']] if spec['sheet'] in wb.sheetnames else None
    t = ws.tables.get(spec['table']) if ws is not None else None
    if t is not None:
        names = [c.name for c in t.tableColumns]
        last_row = int(re.sub(r'[A-Z]+', '', t.ref.split(':')[1]))
        have = {str(dv.sqref) for dv in ws.data_validations.dataValidation}
        for col, key in (('UK Skill Level', 'uk_skill_levels'), ('UK Lane', 'uk_lanes')):
            if col not in names:
                continue
            letter = get_column_letter(names.index(col) + 1)
            ref = f'{letter}2:{letter}{max(2, last_row)}'
            if any(h.startswith(f'{letter}2:') for h in have):
                continue
            dv = DataValidation(type='list', formula1='"' + ','.join(spec[key]) + '"', allow_blank=True, showErrorMessage=True)
            dv.add(ref)
            ws.add_data_validation(dv)
            done.append(f'{col} drop-down')
    dash = wb['Dashboard'] if 'Dashboard' in wb.sheetnames else None
    if dash is not None and dash['R13'].value is None and dash['R14'].value is None:
        for ref, v in uk_dash_cells().items():
            dash[ref].value = v
            dash[ref].font = Font(name='Arial', size=12 if ref == 'R13' else 10, bold=ref in ('R13', 'R14', 'S14', 'R21', 'S21'), color='1F3A5F' if ref == 'R13' else None)
        dash.column_dimensions['R'].width = 20
        done.append('Dashboard R13:S26 (open UK rows by job code)')
    return done


def add_views(wb):
    """The LinkedIn Queue sheet and the Dashboard's L13:P26 blocks, when they are not there yet. Returns the cells written
    as formulas (the caller marks them as dynamic arrays after saving)."""
    from openpyxl.worksheet.formula import ArrayFormula
    from openpyxl.styles import Font, Alignment
    done, arrays = [], {}
    dash = wb['Dashboard'] if 'Dashboard' in wb.sheetnames else None
    heading = Font(name='Arial', size=12, bold=True, color='1F3A5F')
    hdr_font, hdr_fill = Font(name='Arial', size=10, bold=True, color='FFFFFF'), PatternFill('solid', fgColor='1F3A5F')
    body = Font(name='Arial', size=10)

    def put(ws, cells, sheet_name):
        for ref, v in cells.items():
            c = ws[ref]
            if isinstance(v, str) and v.startswith('='):
                c.value = ArrayFormula(ref, '=' + _stored(v[1:]))
                arrays.setdefault(sheet_name, []).append(ref)
            else:
                c.value = v
            c.font = body
    if dash is not None and dash['L13'].value is None and dash['L20'].value is None:
        put(dash, DASH_VIEWS, 'Dashboard')
        for ref in ('L13', 'L20'):
            dash[ref].font = heading
        for ref in ('L21', 'M21', 'N21', 'O21', 'P21'):
            dash[ref].font, dash[ref].fill = hdr_font, hdr_fill
        dash['M14'].number_format = 'd-mmm-yy'
        for r in range(22, 26):
            dash[f'P{r}'].number_format = '0%'
        for r in range(14, 20):
            dash[f'M{r}'].alignment = Alignment(horizontal='left')
        dash.column_dimensions['L'].width, dash.column_dimensions['M'].width = 18, 24
        done.append('Dashboard L13:P26 (this week, ask test by contact type)')
    kpi = wb['Weekly KPIs'] if 'Weekly KPIs' in wb.sheetnames else None
    if dash is not None and kpi is not None and kpi['L1'].value != 'Actual Referral Asks' and kpi['F1'].value and 'Outreach' in str(kpi['F1'].value):
        for ref, v in KPI_SPLIT_HEAD.items():
            kpi[ref].value = v
            kpi[ref]._style = copy(kpi['J1']._style)
        for r in range(2, kpi.max_row + 1):
            if not isinstance(kpi[f'A{r}'].value, (datetime.date, datetime.datetime, int, float)):
                continue
            for ref, f in kpi_split_row(r).items():
                kpi[ref].value = f
            kpi[f'K{r}'].value = kpi_referral_target(kpi[f'C{r}'].value)
            for col in 'KLM':
                kpi[f'{col}{r}']._style = copy(kpi[f'H{r}']._style)
        for col in 'KLM':
            kpi.column_dimensions[col].width = 16
        put(dash, DASH_SPLIT, 'Dashboard')
        done.append('Weekly KPIs split (application notes, referral asks, follow-ups) and Dashboard N16:O17')
    if 'LinkedIn Queue' not in wb.sheetnames and SCHEMA['outreach']['sheet'] in wb.sheetnames:
        ws = wb.create_sheet('LinkedIn Queue', wb.sheetnames.index(SCHEMA['outreach']['sheet']) + 1)
        put(ws, {k: v for k, v in QUEUE_VIEWS.items() if not str(v).startswith('=')}, 'LinkedIn Queue')
        for ref in ('A1', 'J1', 'P1'):
            ws[ref].font = heading
        for row in ('A3:H3', 'J3:N3', 'P3:R3'):
            for c in ws[row][0]:
                c.font, c.fill = hdr_font, hdr_fill
        for col, w in QUEUE_WIDTHS.items():
            ws.column_dimensions[col].width = w
        for r in range(4, 301):
            for col in 'GN':   # no wrap, so a long draft stays one line high (the full text shows in the formula bar)
                ws[f'{col}{r}'].alignment = Alignment(wrap_text=False, vertical='top')
            ws[f'M{r}'].number_format = 'd-mmm-yy'
        done.append('LinkedIn Queue sheet')
    if 'LinkedIn Queue' in wb.sheetnames and wb['LinkedIn Queue']['AM1'].value is None:
        ws = wb['LinkedIn Queue']
        put(ws, {k: v for k, v in FIND_VIEWS.items() if not str(v).startswith('=')}, 'LinkedIn Queue')
        ws['AM1'].font = heading
        for c in ws['AM3:AQ3'][0]:
            c.font, c.fill = hdr_font, hdr_fill
        for col, w in FIND_WIDTHS.items():
            ws.column_dimensions[col].width = w
        done.append('LinkedIn Queue: Find contact (AM:AQ)')
    if 'LinkedIn Queue' in wb.sheetnames:
        k = queue_to_values(wb['LinkedIn Queue'])
        if k:
            done.append(f'LinkedIn Queue: {k} formulas removed (the run writes it as values)')
            arrays.pop('LinkedIn Queue', None)
    k = as_of_formulas(wb)
    if k:
        done.append(f'{k} TODAY() formulas now count from ControlTbl[As Of]')
    return done, arrays


def put_queue_cells(ws):
    from openpyxl.styles import Font
    from openpyxl.utils import column_index_from_string, get_column_letter
    body = Font(name='Arial', size=10)
    for r in QUEUE_ROWS:
        for ref, f in queue_cells(r).items():
            ws[ref].value = '=' + _stored(f[1:])
            ws[ref].font = body
    a, b = (column_index_from_string(c) for c in QUEUE_HELPER_COLS)
    for i in range(a, b + 1):
        ws.column_dimensions[get_column_letter(i)].hidden = True


def put_find_cells(ws):
    from openpyxl.styles import Font
    from openpyxl.utils import column_index_from_string, get_column_letter
    body = Font(name='Arial', size=10)
    for r in QUEUE_ROWS:
        for ref, f in find_cells(r).items():
            ws[ref].value = '=' + _stored(f[1:])
            ws[ref].font = body
    a, b = (column_index_from_string(c) for c in FIND_HELPER_COLS)
    for i in range(a, b + 1):
        ws.column_dimensions[get_column_letter(i)].hidden = True


def mark_dynamic_arrays(path, arrays):
    """Marks the given formula cells as dynamic array formulas (what Excel 365 does for a spilling formula), so they
    spill instead of being read as old-style array formulas: cm="1" on each cell and the XLDAPR metadata part."""
    import zipfile
    import shutil
    if not arrays:
        return
    tmp = str(path) + '.tmp'
    with zipfile.ZipFile(path) as z:
        files = {n: z.read(n) for n in z.namelist()}
    wbxml = files['xl/workbook.xml'].decode()
    rels = files['xl/_rels/workbook.xml.rels'].decode()
    sheet_file = {}
    for m in re.finditer(r'<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"', wbxml):
        t = re.search(r'Id="' + m.group(2) + r'"[^>]*Target="/?(?:xl/)?([^"]+)"', rels) or re.search(r'Target="/?(?:xl/)?([^"]+)"[^>]*Id="' + m.group(2) + '"', rels)
        sheet_file[m.group(1)] = 'xl/' + t.group(1)
    for sheet, refs in arrays.items():
        x = files[sheet_file[sheet]].decode()
        for ref in refs:
            x = re.sub(r'<c r="' + ref + r'"(?![^>]*\bcm=)', f'<c r="{ref}" cm="1"', x, count=1)
        files[sheet_file[sheet]] = x.encode()
    if 'xl/metadata.xml' not in files:
        files['xl/metadata.xml'] = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<metadata xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:xda="http://schemas.microsoft.com/office/spreadsheetml/2017/dynamicarray"><metadataTypes count="1"><metadataType name="XLDAPR" '
            'minSupportedVersion="120000" copy="1" pasteAll="1" pasteValues="1" merge="1" splitFirst="1" rowColShift="1" clearFormats="1" '
            'clearComments="1" assign="1" coerce="1" cellMeta="1"/></metadataTypes><futureMetadata name="XLDAPR" count="1"><bk><extLst>'
            '<ext uri="{bdbb8cdc-fa1e-496e-a857-3c3f30c029c3}"><xda:dynamicArrayProperties fDynamic="1" fCollapsed="0"/></ext></extLst></bk>'
            '</futureMetadata><cellMetadata count="1"><bk><rc t="1" v="0"/></bk></cellMetadata></metadata>').encode()
        ct = files['[Content_Types].xml'].decode()
        files['[Content_Types].xml'] = ct.replace('</Types>', '<Override PartName="/xl/metadata.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheetMetadata+xml"/></Types>').encode()
        files['xl/_rels/workbook.xml.rels'] = rels.replace('</Relationships>', '<Relationship Id="rIdXlMeta1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sheetMetadata" Target="metadata.xml"/></Relationships>').encode()
    with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as z:
        for n, b in files.items():
            z.writestr(n, b)
    shutil.move(tmp, path)


def main(src, dst):
    if Path(src).resolve() == Path(dst).resolve():
        sys.exit('Write to a new file; the input is not changed.')
    wb = openpyxl.load_workbook(src)
    if SCHEMA['outreach']['table'] in wb[SCHEMA['outreach']['sheet']].tables:
        done = rename_columns(wb)
        added = add_markets(wb) + add_list_values(wb)
        ctl = add_control(wb)
        cols = add_log_columns(wb)
        guide = add_guide_rows(wb)
        views, arrays = add_views(wb)
        views += add_uk_job_code(wb)
        tidied = tidy_below_tables(wb)
        wb.save(dst)
        mark_dynamic_arrays(dst, arrays)
        print(f'wrote {dst}: already upgraded; ' + ('removed below tables: ' + ', '.join(tidied) + '; ' if tidied else '') + ('Guide rows: ' + ', '.join(guide) + '; ' if guide else '') + ('renamed ' + '; '.join(done) if done else 'column names already current')
              + ('; lists: added ' + ', '.join(added) if added else '') + (f'; control table at Dashboard {ctl}' if ctl else '') + ('; new columns: ' + ', '.join(cols) if cols else '')
              + ('; views: ' + ', '.join(views) if views else ''))
        return
    header_src = wb[SCHEMA['pipeline']['sheet']].cell(1, 1)
    rows = {}
    for key, prepared in (('pipeline', 501), ('outreach', 501), ('targets', 101)):
        prep = wb[SCHEMA[key]['sheet']].max_row
        rows[key] = upgrade_sheet(wb, key, min(prep, prepared))
    changed = convert_formulas(wb)
    add_markets(wb)
    add_list_values(wb)
    today = datetime.datetime.combine(datetime.date.today(), datetime.time())
    add_log_sheet(wb, 'holds', {'Date': today, 'Company': '(setup)', 'Stage': 'setup', 'Run ID': 'setup',
                                'Reason': 'Workbook prepared for the agent. Each run adds a row here for every company or role it skipped, with the reason.'}, header_src)
    add_log_sheet(wb, 'runs', {'run_id': 'setup', 'date': today, 'mode': 'setup'}, header_src)
    add_log_sheet(wb, 'suppression', {'Type': 'domain', 'Value': 'example.invalid', 'Added': today,
                                      'Reason': 'Example row (matches nothing). Add a company, domain, person (LinkedIn URL) or email the agent must never contact.'},
                  header_src, {'Type': 'company,domain,person,email'})
    add_control(wb)
    update_guide(wb)
    views, arrays = add_views(wb)
    add_uk_job_code(wb)
    tidy_below_tables(wb)
    wb.save(dst)
    mark_dynamic_arrays(dst, arrays)
    print(f"wrote {dst}: Pipeline rows 2-{rows['pipeline']}, Outreach rows 2-{rows['outreach']}, "
          f"Target Companies rows 2-{rows['targets']}; {changed} dashboard/KPI formulas now use the tables.")


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
