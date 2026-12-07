#!/usr/bin/env python3
"""6 Dec 2026 (item 21): the tidy step of tools/upgrade_tracker.py and the new tools/check_workbook.mjs rules, on made-up
workbooks: empty formatted rows below a table are removed, drop-downs and colour rules end at the table, a value below a table
stops the script, and check_workbook FAILs rows stored below a table, rules past it and a rule over another sheet's columns.
Usage: python3 test/check_workbook_tidy.py
"""
import json
import pathlib
import subprocess
import sys
import tempfile

import openpyxl
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import upgrade_tracker as U  # noqa: E402

fails = 0


def ok(cond, msg):
    global fails
    print(('PASS ' if cond else 'FAIL ') + msg)
    if not cond:
        fails += 1


def made_up(value_below=False):
    """the template with 300 formatted empty rows, a drop-down and a colour rule to row 300 under Pipeline"""
    wb = openpyxl.load_workbook(ROOT / 'sample-data/job_search_tracker_template.xlsx')
    ws = wb['Pipeline']
    last = int(''.join(ch for ch in ws.tables['PipelineTbl'].ref.split(':')[1] if ch.isdigit()))
    for r in range(last + 1, 301):
        ws.row_dimensions[r].height = 18
        ws.cell(r, 2).fill = PatternFill('solid', fgColor='FFF3F4F6')
    dv = DataValidation(type='list', formula1='"A,B"', allow_blank=True)
    dv.add('G2:G300')
    ws.add_data_validation(dv)
    ws.conditional_formatting.add('A2:C300', FormulaRule(formula=['COUNTIFS(Outreach!$K:$K,$A2)>0'], fill=PatternFill('solid', bgColor='FFE2EFDA')))
    if value_below:
        ws.cell(250, 3).value = 'typed below the table'
    return wb, last


with tempfile.TemporaryDirectory() as d:
    wb, last = made_up()
    bad = pathlib.Path(d, 'bad.xlsx'); wb.save(bad)
    out = subprocess.run(['node', str(ROOT / 'tools/check_workbook.mjs'), '--file', str(bad)], capture_output=True, text=True).stdout
    ok(f'FAIL Pipeline: at most 50 rows stored below its table (296 below row {last})' in out, 'check_workbook: FAIL when a sheet stores more than 50 rows below its table')
    ok('FAIL Pipeline: no colour rule or drop-down runs past the table' in out and 'drop-down G2:G300' in out and 'colour rule A2:C300' in out, 'check_workbook: FAIL when a colour rule or drop-down runs past the table')
    ok('FAIL Pipeline: no colour rule counts over whole columns of another sheet' in out, 'check_workbook: FAIL when a colour rule counts over whole columns of another sheet')

    wb, last = made_up()
    done = U.tidy_below_tables(wb)
    ws = wb['Pipeline']
    ok(any(x.startswith('Pipeline 296 empty rows') for x in done) and ws.max_row == last, f'tidy: the 296 empty rows below Pipeline are removed ({done})')
    sq = [str(v.sqref) for v in ws.data_validations.dataValidation]
    ok('G2:G300' not in sq and f'G2:G{last}' in sq, f'tidy: drop-downs end at the table ({sq[-1]})')
    cf = [str(c.sqref) for c in ws.conditional_formatting]
    ok(f'A2:C{last}' in cf and 'A2:C300' not in cf, f'tidy: colour rules end at the table ({cf})')
    good = pathlib.Path(d, 'good.xlsx'); wb.save(good)
    out = subprocess.run(['node', str(ROOT / 'tools/check_workbook.mjs'), '--file', str(good)], capture_output=True, text=True).stdout
    ok('FAIL Pipeline: at most 50' not in out and 'FAIL Pipeline: no colour rule or drop-down runs past' not in out, 'after the tidy, check_workbook passes those rules')

    wb, last = made_up(value_below=True)
    try:
        U.tidy_below_tables(wb); stopped = False
    except SystemExit as e:
        stopped = 'values below the table' in str(e) and 'C250' in str(e)
    ok(stopped, 'tidy: a value below a table stops the script (nothing removed)')

print(f'\n{fails} FAILED' if fails else '\nALL PASSED')
sys.exit(1 if fails else 0)
