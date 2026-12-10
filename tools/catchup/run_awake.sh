#!/bin/bash
# Holds the Mac awake while a run of the agent is in progress, and lets it sleep again within 90 seconds of the end.
# launchd starts this every 60 seconds (install_run_awake.sh). It reads n8n's database read-only: an execution of the
# workflow with no end time, started in the last 3 hours, is a run in progress. Then it holds the Mac for 90 seconds
# (caffeinate -i -s: no idle sleep, and no system sleep on power); the next check renews it. It never starts or stops a run.
#   run_awake.sh <workflow id> [database] [files folder]
# with a files folder it also writes power_state.json there every minute (read only: pmset -g batt and the
# System Capabilities flag of IOPMrootDomain, where a dark wake has no graphics bit). A scheduled run reads it before any Graph
# call (Config run_guard.power_file).
WF="${1:?workflow id}"
DB="${2:-$HOME/.n8n/database.sqlite}"
FILES="${3:-}"
if [ -n "$FILES" ] && [ -d "$FILES" ]; then
  BATT=$(/usr/bin/pmset -g batt 2>/dev/null)
  SRC="power unknown"; case "$BATT" in *"Battery Power"*) SRC="on battery";; *"AC Power"*) SRC="on mains power";; esac
  PCT=$(echo "$BATT" | sed -n 's/.*[[:space:]]\([0-9]*\)%.*/\1/p' | head -1)
  CAPS=$(/usr/sbin/ioreg -n IOPMrootDomain -r -d 1 2>/dev/null | sed -n 's/.*"System Capabilities" = \([0-9]*\).*/\1/p' | head -1)
  FULL=null; [ -n "$CAPS" ] && { if [ $((CAPS & 2)) -ne 0 ]; then FULL=true; else FULL=false; fi; }
  printf '{"at":"%s","at_ms":%s000,"source":"%s","battery":%s,"capabilities":%s,"full_wake":%s}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$(date +%s)" "$SRC" "${PCT:-null}" "${CAPS:-null}" "$FULL" > "$FILES/power_state.json.tmp" \
    && mv "$FILES/power_state.json.tmp" "$FILES/power_state.json"
fi
[ -r "$DB" ] || exit 0
RUNNING=$(/usr/bin/sqlite3 -readonly "file:$DB?mode=ro" \
  "select count(*) from execution_entity where workflowId='$WF' and stoppedAt is null and status in ('new','running','waiting') and startedAt > datetime('now','-3 hours');" 2>/dev/null || echo 0)
if [ "${RUNNING:-0}" -gt 0 ]; then exec /usr/bin/caffeinate -i -s -t 90; fi
