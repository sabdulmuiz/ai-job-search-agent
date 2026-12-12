// what a scheduled task does when the agent is Paused. The run, the backlog run, the
// 09:00 review and the packs task stop. The 10:11 fix task still runs when a planner fix request for today is waiting in
// private/agent_inbox/ (a fix request changes code and private files, never the tracker's picks): then it does the fix request
// only (no planner review applied, no open check, no apply marks). Pure function; private/agent_paused.mjs uses it.
// files: the names in private/agent_inbox/; today: 'YYYY-MM-DD'.
export function fixRequestsToday(files, today) {
  const names = new Set(files);
  return files.filter(f => f.startsWith(today) && /\.md$/.test(f) && !/_result\.md$/.test(f) && !/prompt/i.test(f))
    .filter(f => !names.has(f.replace(/\.md$/, '_result.md')));
}
// state: 'paused' | 'on' | 'unknown'; task: 'fix' or anything else. Returns { exit, line }: 0 go on, 10 stop, 11 fix request only, 2 unknown.
export function pauseGate(state, task, files = [], today = '') {
  if (state === 'on') return { exit: 0, line: 'agent on' };
  if (state !== 'paused') return { exit: 2, line: `agent state unknown: ${state}` };
  if (task === 'fix') {
    const req = fixRequestsToday(files, today);
    if (req.length) return { exit: 11, line: `agent paused: fix request for today found (${req.join(', ')}): fix request only` };
  }
  return { exit: 10, line: 'agent paused: nothing to do' };
}
