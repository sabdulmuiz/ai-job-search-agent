#!/bin/bash
# Imports and publishes your two configured workflows into your local n8n, then restarts n8n so the published version runs.
# Stops if a run is going, or if you saved a workflow in the editor since the last import (so your edits are not lost).
#   node src/build.mjs && node tools/configure.mjs && bash tools/publish.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${N8N_DB:-$HOME/.n8n/database.sqlite}"
N8N="${N8N_BIN:+node $N8N_BIN}"; N8N="${N8N:-n8n}"
WF=$(node -e "console.log(require('./private/settings.json').workflow_id||'')")
LWF=$(node -e "console.log(require('./private/settings.json').links_workflow_id||'')")
[ -n "$WF" ] && [ -n "$LWF" ] || { echo "STOP: run node tools/configure.mjs first"; exit 1; }
[ "$(sqlite3 "$DB" "select count(*) from execution_entity where status in ('running','new','waiting')")" = "0" ] || { echo "STOP: a run is going; try again when it ends"; exit 1; }
for id in "$WF" "$LWF"; do
  a=$(sqlite3 "$DB" "select authors from workflow_history where workflowId='$id' order by createdAt desc limit 1")
  if [ -n "$a" ] && [ "$a" != "import" ]; then echo "STOP: workflow $id was saved in the editor by '$a'; copy your change into src/ first"; exit 1; fi
done
$N8N import:workflow --input=private/job_search_agent_configured.json 2>&1 | tail -1
$N8N publish:workflow --id="$WF" 2>&1 | tail -1
$N8N import:workflow --input=private/job_search_agent_links_configured.json 2>&1 | tail -1
$N8N publish:workflow --id="$LWF" 2>&1 | tail -1
echo "Published. Restart n8n so the published versions run (for example: launchctl kickstart -k gui/\$(id -u)/<your n8n LaunchAgent>, or stop and start n8n)."
