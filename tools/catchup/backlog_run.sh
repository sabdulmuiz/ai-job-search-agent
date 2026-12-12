#!/bin/bash
# Evening backlog run (2 Dec 2026, Part G; macOS). launchd starts this at 20:13 daily until the run guard says the backlog run is over. It asks n8n for a backlog run
# through the agent's webhook (kind=backlog; the token goes in the X-Agent-Token header). The run guard decides: it researches
# Target Companies only (never researched first, then the oldest overdue), with no alert mail, Apify, JSearch or LinkedIn search,
# and never twice a day, while a run is going or while the agent is paused. When the guard says the backlog run is over (past Config
# backlog_run.until, or the backlog is cleared), this job removes itself. Installed by tools/catchup/install_backlog_run.sh.
# the end date is read from Config each evening (the run guard checks backlog_run.until); this script keeps no date of
# its own (on 10 Dec a date fixed at install removed the job a week early).
DIR="$HOME/.job-search-agent"
LOG="$HOME/Library/Logs/job-search-agent-backlog.log"
URL="${JOB_AGENT_URL:-http://localhost:5678/webhook/job-agent-run}"
LABEL="${JOB_AGENT_BACKLOG_LABEL:-com.jobsearchagent.backlog}"
log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >> "$LOG"; }
remove_self() { log "removing the evening backlog job: $1"; rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"; launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null; exit 0; }

TODAY="${JOB_AGENT_FAKE_TODAY:-$(date +%Y-%m-%d)}"
[ "$(cat "$DIR/backlog_last_day" 2>/dev/null)" = "$TODAY" ] && exit 0
HM=$((10#${JOB_AGENT_FAKE_HM:-$(date +%H%M)}))
[ "$HM" -lt 2000 ] && exit 0                                    # launchd may start it at login or on wake: evenings only
[ -r "$DIR/token" ] || { log "no token file"; exit 0; }
on_batt() { /usr/bin/pmset -g batt 2>/dev/null | grep -q "Battery Power"; }
# asleep = no graphics in IOPMrootDomain's System Capabilities right now (a dark wake); the pmset log's last wake only
# when ioreg gives nothing. On 10 Dec the log's last wake was a full one from the night before while the Mac slept on battery.
dark_wake() {
  local c; c=$(/usr/sbin/ioreg -n IOPMrootDomain -r -d 1 2>/dev/null | sed -n 's/.*"System Capabilities" = \([0-9]*\).*/\1/p' | head -1)
  if [ -n "${JOB_AGENT_FAKE_CAPS:-}" ]; then c="$JOB_AGENT_FAKE_CAPS"; fi
  if [ -n "$c" ]; then [ $((c & 2)) -eq 0 ]; return; fi
  /usr/bin/pmset -g log 2>/dev/null | grep -E "[[:space:]](DarkWake|Wake)[[:space:]]+(DarkWake from|Wake from)" | tail -1 | grep -q "DarkWake from"; }
if on_batt && dark_wake; then log "not started: on battery after a dark wake"; exit 0; fi
POWER=mains; on_batt && POWER=battery
"${JOB_AGENT_CAFFEINATE:-/usr/bin/caffeinate}" -i -s -t 3600 &
for i in $(seq 1 10); do curl -s -m 5 -o /dev/null "${JOB_AGENT_HEALTH:-http://localhost:5678/healthz}" && break; sleep 30; done
PAGE=$(printf 'header = "X-Agent-Token: %s"\n' "$(cat "$DIR/token")" | curl -s -m 60 -G "$URL" --config - --data-urlencode "kind=backlog" --data-urlencode "power=$POWER")
case "$PAGE" in
  *"Started a live run"*)        log "backlog run started"; echo "$TODAY" > "$DIR/backlog_last_day" ;;
  *"backlog run is over"*)       remove_self "the guard says the backlog run is over ($(echo "$PAGE" | sed -e 's/<[^>]*>//g' | tr -s ' \n' ' ' | cut -c1-160))" ;;
  *"already happened today"*|*"already going"*|*"is paused"*) log "not started: $(echo "$PAGE" | sed -e 's/<[^>]*>//g' | tr -s ' \n' ' ' | cut -c1-160)"; echo "$TODAY" > "$DIR/backlog_last_day" ;;
  *)                             log "not started: $(echo "$PAGE" | sed -e 's/<[^>]*>//g' | tr -s ' \n' ' ' | cut -c1-200)" ;;
esac
exit 0
