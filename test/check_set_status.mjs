// Checks the "Set status" link (6 Dec 2026, item 23) outside n8n, on made-up rows: the token and the allowed values, what goes with
// each status, a typed date kept, closed rows and moves back only with force, park only with park=1, inbox.write off, the read-back
// over three tables, the local server's page and the workflow branch. Mark applied keeps working (test/check_mark_applied.mjs).
// Usage: node test/check_set_status.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-06T09:00:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => '2026-12-06', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.started_ms = NOW; C.today = '2026-12-06'; C.dry_run = false; C.write_enabled = true; C.excel_workbook_id = 'TESTBOOK'; C.inbox = { ...C.inbox, write: true };
const items = arr => ({ first: () => ({ json: arr[0] }), all: () => arr.map(j => ({ json: j })) });
const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
const src = f => read(f).replace('//@helpers', () => read('_helpers.js')).replace('//@inbox', () => read('_inbox.js'));
const run = async (file, nodes, cfg) => (await new AsyncFn('$', '$input', src(file))(n => { if (n === 'Status Config') return items([cfg]); if (!(n in nodes)) throw new Error('node not run: ' + n); return items(nodes[n]); }, items([{}]))).map(i => i.json);
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const H = new Function('$', read('_helpers.js') + '\nreturn { sha256, xlDate };')(n => { if (n === 'Config') return one(C); throw new Error('x'); });
const TOKEN = 'made-up-token-for-tests';
const cfg = { ...C, run_link: { token_sha256: H.sha256(TOKEN) } };
const link = (q, tok) => ({ 'Set Status Link': [{ query: q, headers: tok ? { 'x-agent-token': tok } : {} }] });
const start = async q => (await run('status_start.js', link(q, TOKEN), cfg))[0];

// the Status drop-down: Config's list is the template's own drop-down
const DROP = ['Shortlisted', 'Applied', 'Outreach Sent', 'Replied', 'Screening', 'Interview 1', 'Interview 2+', 'Case / Task', 'Offer', 'Rejected', 'Ghosted', 'Withdrawn', 'Expired', 'Not accepting applications'];
ok(JSON.stringify(C.set_status.statuses) === JSON.stringify(DROP), 'Config set_status.statuses is the Status drop-down');
ok((await run('status_start.js', link({ date: '2026-12-06', ids: '1', status: 'Expired', by: 'you' }), cfg))[0].status === 403
  && (await run('status_start.js', link({ date: '2026-12-06', ids: '1', status: 'Expired', by: 'you' }, 'wrong'), cfg))[0].status === 403, 'no token or a wrong token = 403');
const badSt = await start({ date: '2026-12-06', ids: '1', status: 'Closed', by: 'you' });
ok(badSt.status === 400 && /status must be one of: Shortlisted, Applied, .*Not accepting applications/.test(JSON.parse(badSt.page).why), 'a status not on the drop-down is refused with the list');
ok((await start({ date: '2026-12-06', ids: '1', status: 'Expired', by: 'someone' })).status === 400 && (await start({ date: '6/12/2026', ids: '1', status: 'Expired', by: 'you' })).status === 400
  && (await start({ date: '2026-12-06', ids: '', status: 'Expired', by: 'you' })).status === 400, 'by other than you, chat or planner, a bad date or no IDs = 400');
const s1 = await start({ date: '2026-12-06', ids: '1,x', status: 'interview 1', by: 'planner', note: 'email 3f2a confirmed', park: '1', force: '' });
ok(s1.ok && s1.ids.join() === '1' && s1.bad.join() === 'x' && s1.park === true && s1.force === false && s1.by === 'planner', 'right token: IDs, flags and the note read');

const D = H.xlDate('2026-12-06');
const PH = ['ID', 'Company', 'Role', 'Applied Date', 'Status', 'Interview Date', 'Next Action', 'Notes'];
const pipeline = { address: 'Pipeline!A1:H9', values: [PH,
  [1, 'Harbor Analytics', 'Revenue Operations Analyst', 46350, 'Applied', '', 'Follow up', 'Old note'],
  [2, 'Lantern Labs', 'Data Analyst', 46350, 'Applied', 46355, '', ''],
  [3, 'Quiet Co', 'Office Analyst', '', 'Shortlisted', '', 'APPLY TODAY (2): Apply with a tailored CV', ''],
  [4, 'Willow Freight', 'Business Analyst', 46340, 'Interview 1', '', '', ''],
  [5, 'Closed Co', 'Strategy Analyst', '', 'Expired', '', '', ''],
  [6, 'Park Co', 'Strategy Analyst', 46340, 'Applied', '', '', ''],
  [7, 'Fresh Co', 'BI Analyst', '', 'Shortlisted', '', 'PICK (4): Apply', ''],
  [8, 'Same Co', 'Analyst', '', 'Withdrawn', '', '', '']] };
const OH = ['Name', 'Company', 'Date Sent', 'Linked Pipeline ID', 'Notes'];
const outreach = { address: 'Outreach!A1:E4', values: [OH,
  ['A Person', 'Quiet Co', '', 3, ''], ['B Person', 'Quiet Co', 46350, 3, ''], ['C Person', 'Quiet Co', '', 3, 'Not sending: no reply wanted']] };
const targets = { address: "'Target Companies'!A1:C3", values: [['Company', 'Status', 'Notes'], ['Park Co', 'Applied', ''], ['Harbor Analytics', 'Researched', '']] };
const plan = async (q, c = cfg) => { const S = await start({ date: '2026-12-06', by: 'you', ...q });
  const m = (await run('status_match.js', { 'Status Start': [S], 'Status Pipeline': [pipeline], 'Status Outreach': [outreach], 'Status Targets': [targets] }, c))[0];
  return { m, cell: (sh, a) => ((m.cells || []).find(x => x.sheet === sh && x.address === a) || {}).values, res: Object.fromEntries((m.results || []).map(r => [r.id, r.result])) }; };

let p = await plan({ ids: '1,2', status: 'Interview 1', note: 'call on Tuesday' });
ok(String(p.cell('Pipeline', 'E2')) === 'Interview 1' && String(p.cell('Pipeline', 'F2')) === String(D) && /Old note\nInterview 1 2026-12-06 \(set by you: call on Tuesday\)$/.test(String(p.cell('Pipeline', 'H2'))), 'Interview 1: Status, an empty Interview Date filled, one Notes line');
ok(String(p.cell('Pipeline', 'E3')) === 'Interview 1' && !p.cell('Pipeline', 'F3') && /Interview Date kept/.test(p.res[2]), 'a typed Interview Date is kept');
// interview statuses write Next Action from the Interview Date the row held, or "date to confirm"
ok(String(p.cell('Pipeline', 'G2')) === 'Interview 1: date to confirm' && String(p.cell('Pipeline', 'G3')) === 'Interview 1: 2026-11-29', 'Interview 1: Next Action "Interview 1: date to confirm" (no date before) or "Interview 1: <Interview Date>"');
p = await plan({ ids: '3', status: 'Screening', force: '1' });
ok(String(p.cell('Pipeline', 'G4')) === 'Screening: date to confirm' && /Next Action "Screening: date to confirm"/.test(p.res[3]), 'Screening replaces "APPLY TODAY (2): Apply with a tailored CV" with "Screening: date to confirm"');
p = await plan({ ids: '4', status: 'Interview 2+' });
ok(String(p.cell('Pipeline', 'G5')) === 'Interview 2+: date to confirm', 'Interview 2+ on a row with no Next Action');
p = await plan({ ids: '1', status: 'Offer' });
ok(String(p.cell('Pipeline', 'G2')) === 'Offer: date to confirm', 'Offer writes Next Action too');
p = await plan({ ids: '1', status: 'Rejected' });
ok(String(p.cell('Pipeline', 'G2')) === 'Rejected 2026-12-06', 'Rejected keeps its own Next Action ("Rejected <date>")');
p = await plan({ ids: '3', status: 'Expired', note: 'posting gone' });
ok(String(p.cell('Pipeline', 'G4')) === 'Apply with a tailored CV' && String(p.cell('Outreach', 'E2')) === 'Not sending (role Expired 2026-12-06)' && !p.cell('Outreach', 'E3') && !p.cell('Outreach', 'E4')
  && /pick mark removed; 1 unsent Outreach row/.test(p.res[3]), 'Expired: the mark removed, only unsent Outreach rows without a Not sending line get one');
p = await plan({ ids: '3', status: 'Not accepting applications' });
ok(String(p.cell('Pipeline', 'E4')) === 'Not accepting applications' && /^Not accepting applications 2026-12-06 \(set by you\)$/.test(String(p.cell('Pipeline', 'H4'))), 'Not accepting applications: same as Expired; no note = "(set by you)"');
p = await plan({ ids: '6', status: 'Rejected' });
ok(String(p.cell('Pipeline', 'G7')) === 'Rejected 2026-12-06' && !(p.m.cells || []).some(c => c.sheet === 'Target Companies'), 'Rejected: Next Action "Rejected <date>"; no park without park=1');
p = await plan({ ids: '6', status: 'Rejected', park: '1' });
ok(String(p.cell('Target Companies', 'B2')) === 'Parked' && /Parked by agent after rejection \(Strategy Analyst, 2026-12-06\); back to To research on 2027-03-06/.test(String(p.cell('Target Companies', 'C2'))), 'park=1: the company Parked, with the line the un-park step reads');
p = await plan({ ids: '6', status: 'Ghosted' });
ok(p.m.cells.length === 2 && String(p.cell('Pipeline', 'E7')) === 'Ghosted' && /^Ghosted 2026-12-06 \(set by you\)$/.test(String(p.cell('Pipeline', 'H7'))), 'Ghosted: Status and the Notes line only');
p = await plan({ ids: '4,5', status: 'Applied' });
ok(/moves back in the Status order: add force=1/.test(p.res[4]) && /reopens a closed row: add force=1/.test(p.res[5]) && !p.m.cells.length, 'a move back, or a closed row, changes nothing without force');
p = await plan({ ids: '4', status: 'Screening', force: '1' });
ok(String(p.cell('Pipeline', 'E5')) === 'Screening' && /\(forced\)/.test(p.res[4]), 'force=1: the move back is made and said');
p = await plan({ ids: '7', status: 'Applied', by: 'chat', note: 'applied on the site' });
ok(String(p.cell('Pipeline', 'D8')) === String(D) && String(p.cell('Pipeline', 'E8')) === 'Applied' && String(p.cell('Pipeline', 'G8')) === 'Apply' && /^Applied 2026-12-06 \(set by chat: applied on the site\)$/.test(String(p.cell('Pipeline', 'H8'))),
  'Applied: what Mark applied does (date, Status, mark removed), with the set-status Notes line');
p = await plan({ ids: '8', status: 'Withdrawn' });
ok(!p.m.cells.length && /already Withdrawn/.test(p.res[8]), 'the same status again changes nothing');
p = await plan({ ids: '1', status: 'Interview 1' }, { ...cfg, inbox: { ...cfg.inbox, write: false } });
ok(!p.m.cells.length && p.m.write === false && p.m.planned > 0, 'inbox.write off: nothing written (preview)');

// read-back over the three tables
p = await plan({ ids: '3,6', status: 'Expired' });
const p2 = await plan({ ids: '6', status: 'Rejected', park: '1' });
const mt = { ...p2.m, cells: [...p.m.cells, ...p2.m.cells.filter(c => c.sheet === 'Target Companies')], results: [...p.m.results] };
const apply = (t, sh) => { const a = JSON.parse(JSON.stringify(t)); for (const c of mt.cells.filter(x => x.sheet === sh)) a.values[Number(c.address.slice(1)) - 1][c.address.charCodeAt(0) - 65] = c.values[0][0]; return a; };
const rb = { 'Status Match': [mt], 'Status Read Pipeline': [apply(pipeline, 'Pipeline')], 'Status Read Outreach': [apply(outreach, 'Outreach')], 'Status Read Targets': [apply(targets, 'Target Companies')] };
const rp = JSON.parse((await run('status_reply.js', rb, cfg))[0].page);
ok(rp.done && !rp.write_errors.length && rp.cells === mt.cells.length, 'read-back: every cell on Pipeline, Outreach and Target Companies matches');
const bad = { ...rb, 'Status Read Outreach': [outreach] };
const rp2 = JSON.parse((await run('status_reply.js', bad, cfg))[0].page);
ok(rp2.write_errors.join() === 'Outreach!E2' && /read-back failed/.test(rp2.results.find(r => r.id === '3').result), 'read-back: a cell that did not stick is named with its sheet and its ID flagged');

// the local server
process.env.REFRESH_NOTES_TOKEN_FILE = new URL('../test/build/.status_token', import.meta.url).pathname;
fs.mkdirSync(new URL('../test/build/', import.meta.url), { recursive: true });
fs.writeFileSync(process.env.REFRESH_NOTES_TOKEN_FILE, TOKEN);
const { handle } = await import('../tools/refresh_notes_server.mjs');
let asked = null;
const fake = async (url, o) => { asked = { url, tok: o.headers['X-Agent-Token'] }; return { ok: true, status: 200, text: async () => JSON.stringify(rp) }; };
const [code, text] = await handle('/set-status?date=2026-12-06&ids=3,6&status=expired&by=planner&note=gone', fake);
ok(code === 200 && /^done\n\nSet Expired on 2026-12-06:\n3 Quiet Co - Office Analyst -> /.test(text) && asked.tok === TOKEN && /webhook\/set-status-data\?date=2026-12-06&ids=3%2C6&status=Expired&by=planner&note=gone/.test(asked.url),
  'server: the drop-down spelling, the token header, a plain page with "done" and one line per row');
const [c2, t2] = await handle('/set-status?date=2026-12-06&ids=3&status=Closed&by=you', fake);
ok(c2 === 400 && /Not accepting applications/.test(t2) && /Interview 2\+/.test(t2), 'server: an unknown status is refused with the list');
ok((await handle('/set-status?date=2026-12-06&ids=3&status=Expired&by=you', async () => { throw new Error('ECONNREFUSED'); }))[0] === 502 && (await handle('/mark-applied?ids=1'))[0] === 400, 'server: workflow not reachable = 502; /mark-applied still answers');
fs.rmSync(process.env.REFRESH_NOTES_TOKEN_FILE, { force: true });

// the workflow branch
const wf = JSON.parse(fs.readFileSync(new URL('../workflow/job_search_agent.json', import.meta.url), 'utf8')); { const l = JSON.parse(fs.readFileSync(new URL('../workflow/job_search_agent_links.json', import.meta.url), 'utf8')); wf.nodes.push(...l.nodes); Object.assign(wf.connections, l.connections); }   // item 24b: the local links workflow
const N = n => wf.nodes.find(x => x.name === n);
ok(N('Set Status Link') && N('Set Status Link').parameters.path === 'set-status-data' && N('Status Config') && N('Write Status Cells') && N('Status Read Targets') && N('Mark Applied Link'), 'workflow: webhook /set-status-data, its own Config, cell writes, read-backs; Mark Applied kept');
ok((wf.connections['Write Status Cells'].main[0] || []).some(x => x.node === 'Status Settle') && (wf.connections['Status Settle'].main[0] || []).some(x => x.node === 'Status Read Pipeline'), 'workflow: the read-back follows the writes after a short wait');
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
