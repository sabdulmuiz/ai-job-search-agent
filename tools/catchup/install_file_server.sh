#!/bin/bash
# Keeps the local file server for the packs running: http://localhost:8000/<date>/<pack>/answers.md, which the
# Chrome skill reads. python3 -m http.server on 127.0.0.1 only, serving private/Applications. launchd starts it at login and restarts
# it if it stops. Usage: install_file_server.sh    Remove: install_file_server.sh --remove
set -euo pipefail
LABEL="com.jobsearchagent.fileserver"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
if [ "${1:-}" = "--remove" ]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true; rm -f "$PLIST"; echo "removed $LABEL"; exit 0
fi
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
DIR="$REPO/private/Applications"
PY="$(command -v python3)"
LOG="$HOME/Library/Logs/job-agent-file-server.log"
[ -d "$DIR" ] || { echo "no $DIR"; exit 1; }
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$PY</string><string>-m</string><string>http.server</string><string>8000</string><string>--bind</string><string>127.0.0.1</string><string>--directory</string><string>$DIR</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PL
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "installed: $PLIST (http://localhost:8000/, serving $DIR; log $LOG)"
