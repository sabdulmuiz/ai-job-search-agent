// the fix task runs while Paused only when a planner fix request for today is waiting
import { pauseGate, fixRequestsToday } from '../tools/pause_gate.mjs';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const T = '2026-12-12';
ok(pauseGate('on', 'fix').exit === 0, 'agent on: every task goes on');
ok(pauseGate('paused', 'review', [`${T}.md`], T).exit === 10, 'paused: the review stops even with a request waiting');
ok(pauseGate('paused', 'packs', [`${T}.md`], T).exit === 10, 'paused: the packs task stops');
ok(pauseGate('paused', 'fix', [`${T}.md`], T).exit === 11, 'paused: the fix task runs the fix request for today');
ok(pauseGate('paused', 'fix', [`${T}.md`, `${T}_result.md`], T).exit === 10, 'paused: a request with its result file already written is done');
ok(pauseGate('paused', 'fix', ['2026-12-11.md'], T).exit === 10, "paused: yesterday's request does not wake the fix task");
ok(pauseGate('paused', 'fix', [`${T}_uk_job_code_gate_v3.md`, `fix_task_prompt_${T}.md`], T).exit === 11 && fixRequestsToday([`fix_task_prompt_${T}.md`], T).length === 0, 'a dated request counts; a task prompt file does not');
ok(pauseGate('unknown', 'fix').exit === 2, 'state unknown: exit 2');
console.log(fails ? `${fails} FAILED` : 'all pause gate checks passed'); process.exit(fails ? 1 : 0);
