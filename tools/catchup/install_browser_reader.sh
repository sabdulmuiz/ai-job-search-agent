#!/bin/bash
# Runs the browser careers reader (tools/browser_reader.mjs, Batch F) every morning at 07:31, before the 07:43 run, so the
# run's daily check finds today's browser_jobs.json. It reads the Browser sites listed in browser_sites.json (written by
# each live run) in a headless Chromium, honest User-Agent, one site at a time, and stops at any bot check or sign-in.
# If the Mac was asleep at 07:31, launchd starts it when the Mac wakes. It takes about 3-5 minutes for 10 sites
# (browser_reader.total_time_s caps it at 10 minutes).
# a second job, $LABEL2 at 08:35, runs it with --queue-only after the 07:43 run has written today's posting-text queue
# (the 07:31 pass only ever saw yesterday's); it waits while a run is going and writes browser_queue.json.
# Usage: install_browser_reader.sh <files folder (Config sponsor_check.files_dir)>    Remove: install_browser_reader.sh --remove
set -euo pipefail
LABEL="com.jobsearchagent.browserreader"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LABEL2="com.jobsearchagent.browserqueue"
PLIST2="$HOME/Library/LaunchAgents/$LABEL2.plist"
if [ "${1:-}" = "--remove" ]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true; rm -f "$PLIST"; echo "removed $LABEL"
  launchctl bootout "gui/$(id -u)/$LABEL2" 2>/dev/null || true; rm -f "$PLIST2"; echo "removed $LABEL2"; exit 0
fi
DIR="${1:?files folder needed (Config sponsor_check.files_dir)}"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
NODE="$(command -v node)"
LOG="$HOME/Library/Logs/job-agent-browser-reader.log"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>$REPO/tools/browser_reader.mjs</string><string>--dir</string><string>$DIR</string></array>
  <key>WorkingDirectory</key><string>$REPO</string>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>7</integer><key>Minute</key><integer>31</integer></dict>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PL
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "installed: $PLIST (07:31 daily; log $LOG)"
cat > "$PLIST2" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL2</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>$REPO/tools/browser_reader.mjs</string><string>--dir</string><string>$DIR</string><string>--queue-only</string></array>
  <key>WorkingDirectory</key><string>$REPO</string>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>8</integer><key>Minute</key><integer>35</integer></dict>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PL
launchctl bootout "gui/$(id -u)/$LABEL2" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST2"
echo "installed: $PLIST2 (08:35 daily, queue only; log $LOG)"
