#!/usr/bin/env bash
# End-to-end test in a real n8n (needs Node 24+ and n8n installed; see test/README.md).
# Usage: N8N_BIN=/path/to/n8n/bin/n8n test/run_e2e.sh live|dry
set -euo pipefail
MODE="${1:-live}"
cd "$(dirname "$0")/.."
node src/build.mjs >/dev/null
node test/check_run_guard.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_links_hunter.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_markets.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_scoring.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_drafts.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_tracks.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_sponsor.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_board_seen.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_03.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_careers.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_pay.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_refresh_notes.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_mark_sent.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_mark_applied.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_14.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_16.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_15.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_18.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_19.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_20.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_21.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_22.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_23.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_24.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_sources.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_shared_formulas.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_01.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_04.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_budget.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_02.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_picks.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_06.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_07.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_08.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_09.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_10.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_11.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_12.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_13.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_17.mjs | grep -E '^FAIL|PASSED|FAILED'
# the newer checks (1206eve2 to 1209 were not run here before)
node test/check_rules_25.mjs | grep -iE '^FAIL|PASSED|FAILED'
node test/check_rules_26.mjs | grep -iE '^FAIL|PASSED|FAILED'
node test/check_rules_27.mjs | grep -iE '^FAIL|PASSED|FAILED'
node test/check_rules_28.mjs | grep -iE '^FAIL|PASSED|FAILED'
node test/check_rules_29.mjs | grep -iE '^FAIL|PASSED|FAILED'
node test/check_rules_30.mjs | grep -iE '^FAIL|PASSED|FAILED'
node test/check_rules_31.mjs | grep -iE '^FAIL|PASSED|FAILED'
node test/check_calibration.mjs | grep -iE '^FAIL|PASSED|FAILED'
node test/check_browser_wake.mjs | grep -iE '^FAIL|PASSED|FAILED'
# the UK job code check
node test/check_uk_job_code.mjs | grep -E '^FAIL|PASSED|FAILED'
python3 test/check_cv_symbols.py | grep -E '^FAIL|^SKIP|PASSED|FAILED'
python3 test/check_ats.py | grep -E '^FAIL|^SKIP|PASSED|FAILED'
python3 test/check_echo.py | grep -E '^FAIL|PASSED|FAILED'
python3 test/check_pack.py | grep -E '^FAIL|PASSED|FAILED'
python3 test/check_phone_grade.py | grep -E '^FAIL|^SKIP|PASSED|FAILED'
python3 test/check_interview_prep.py | grep -E '^FAIL|PASSED|FAILED'
python3 test/check_skill_gaps.py | grep -E '^FAIL|PASSED|FAILED'
python3 test/check_workbook_tidy.py | grep -E '^FAIL|PASSED|FAILED'
node test/check_dashboard.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_set_status.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_helper_trim.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_inbox.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_outlook_drafts.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_summary.mjs | grep -E '^FAIL|PASSED|FAILED'
node test/check_rules_05.mjs | grep -E '^FAIL|PASSED|FAILED'
node tools/check_workbook.mjs --file sample-data/job_search_tracker_template.xlsx | grep -E '^FAIL|PASSED|FAILED'
node test/make_test_workflow.mjs "$MODE" >/dev/null
export N8N_USER_FOLDER="${N8N_USER_FOLDER:-$PWD/test/build/n8nhome}" N8N_DIAGNOSTICS_ENABLED=false
# own task-runner port, so the test can run while a normal n8n (port 5679) is up
export N8N_RUNNERS_BROKER_PORT="${N8N_RUNNERS_BROKER_PORT:-5689}"
node "$N8N_BIN" import:workflow --input="test/build/test_$MODE.json" >/dev/null 2>&1
node "$N8N_BIN" execute --id="jsatest$MODE" --rawOutput > "test/build/run_$MODE.json" 2> "test/build/run_$MODE.err"
node test/check_e2e.mjs "test/build/run_$MODE.json" "$MODE"
