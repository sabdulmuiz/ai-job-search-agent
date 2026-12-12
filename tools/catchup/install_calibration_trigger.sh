#!/bin/bash
# Installs the calibration between Sundays (11 Dec 2026, the user approved; macOS, no sudo): ~/Library/LaunchAgents/com.jobsearchagent.calibrate.plist
# runs `node private/calibration_daily.mjs --auto` at 09:25 (the day's decisions into the labelled set and the "Fit disagreements"
# line in the 09:00 report; no model calls) and at 20:45 (the early trigger: calibrate only with 5+ disagreements, no run going,
# the Mac on mains and enough Groq left; a new block goes live only after the three e2e modes pass).
# Usage: tools/catchup/install_calibration_trigger.sh   |   --remove
set -euo pipefail
LABEL="com.jobsearchagent.calibrate"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
if [ "${1:-}" = "--remove" ]; then launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true; rm -f "$PLIST"; echo "removed $LABEL"; exit 0; fi
[ -f "$ROOT/private/calibration_daily.mjs" ] || { echo "private/calibration_daily.mjs not found"; exit 1; }
NODE="$(command -v node)"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>$ROOT/private/calibration_daily.mjs</string><string>--auto</string></array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>StartCalendarInterval</key><array>
    <dict><key>Hour</key><integer>9</integer><key>Minute</key><integer>25</integer></dict>
    <dict><key>Hour</key><integer>20</integer><key>Minute</key><integer>45</integer></dict>
  </array>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/job-agent-calibrate.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/job-agent-calibrate.log</string>
</dict>
</plist>
PL
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "installed: $PLIST (09:25 and 20:45 daily)"
