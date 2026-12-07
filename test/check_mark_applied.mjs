// Checks the "Mark applied" link outside n8n, on made-up rows: the token, Applied Date and Status only on a
// Shortlisted row with no Applied Date, an Applied-or-later row gets only an empty Applied Date, a typed date is kept, closed rows
// and unknown IDs change nothing, the pick mark is removed, the read-back, the local server's page and the workflow branch.
// Usage: node test/check_mark_applied.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-03T14:00:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => '2026-12-03', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.started_ms = NOW; C.today = '2026-12-03'; C.dry_run = false; C.write_enabled = true; C.excel_workbook_id = 'TESTBOOK'; C.inbox = { ...C.inbox, write: true };
const items = arr => ({ first: () => ({ json: arr[0] }), all: () => arr.map(j => ({ json: j })) });
const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
const src = f => read(f).replace('//@helpers', () => read('_helpers.js')).replace('//@inbox', () => read('_inbox.js'));
const run = async (file, nodes, cfg) => (await new AsyncFn('$', '$input', src(file))(n => { if (n === 'Applied Config') return items([cfg]); if (!(n in nodes)) throw new Error('node not run: ' + n); return items(nodes[n]); }, items([{}]))).map(i => i.json);
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const H = new Function('$', read('_helpers.js') + '\nreturn { sha256, xlDate };')(n => { if (n === 'Config') return one(C); throw new Error('x'); });

const TOKEN = 'made-up-token-for-tests';
const cfg = { ...C, run_link: { token_sha256: H.sha256(TOKEN) } };
const link = (q, tok) => ({ 'Mark Applied Link': [{ query: q, headers: tok ? { 'x-agent-token': tok } : {} }] });
ok((await run('applied_start.js', link({ date: '2026-12-03', ids: '1' }), cfg))[0].status === 403 && (await run('applied_start.js', link({ date: '2026-12-03', ids: '1' }, 'wrong'), cfg))[0].status === 403
  && (await run('applied_start.js', link({ date: '3/12/2026', ids: '1' }, TOKEN), cfg))[0].status === 400, 'no token or a wrong token = 403; a bad date = 400');
const S = (await run('applied_start.js', link({ date: '2026-12-03', ids: '1,2,3,4,5,6,99,x' }, TOKEN), cfg))[0];
ok(S.ok && S.ids.join() === '1,2,3,4,5,6,99' && S.bad.join() === 'x', 'right token: IDs read, a non-number listed');

const D = H.xlDate('2026-12-03');
const PH = ['ID', 'Company', 'Role', 'Applied Date', 'Status', 'Next Action', 'Notes'];
const pipeline = { address: 'Pipeline!A1:G7', values: [PH,
  [1, 'Harbor Analytics', 'Revenue Operations Analyst', '', 'Shortlisted', 'APPLY TODAY (2): Apply with a tailored CV', 'Years not stated.'],
  [2, 'Lantern Labs', 'Data Analyst', '', 'Shortlisted', 'PICK (5): Apply with the BA master CV', ''],
  [3, 'Quiet Co', 'Office Analyst', '', 'Expired', '', ''],
  [4, 'Willow Freight', 'Business Analyst', 46340, 'Applied', 'Follow up', ''],
  [5, 'Other Co', 'Strategy Analyst', '', 'Outreach Sent', '', 'Old note'],
  [6, 'Typed Co', 'BI Analyst', 46350, 'Shortlisted', 'APPLY TODAY (1): Apply', '']] };
const mt = (await run('applied_match.js', { 'Applied Start': [S], 'Applied Pipeline': [pipeline] }, cfg))[0];
const cell = a => (mt.cells.find(c => c.address === a) || {}).values;
const res = Object.fromEntries(mt.results.map(r => [r.id, r.result]));
ok(String(cell('D2')) === String(D) && String(cell('E2')) === 'Applied' && /Years not stated\.\nApplied 2026-12-03$/.test(String(cell('G2'))) && String(cell('F2')) === 'Apply with a tailored CV', 'Shortlisted, no date: Applied Date, Status Applied, Notes line, APPLY TODAY mark removed');
ok(String(cell('F3')) === 'Apply with the BA master CV' && String(cell('E3')) === 'Applied', 'a PICK mark is removed too');
ok(!mt.cells.some(c => /4$/.test(c.address)) && /closed row, nothing changed/.test(res[3]), 'a closed row (Expired) changes nothing');
ok(!mt.cells.some(c => /5$/.test(c.address)) && /already has Applied Date 2026-11-14; kept/.test(res[4]), 'a typed Applied Date is kept');
ok(String(cell('D6')) === String(D) && !cell('E6') && /Old note\nApplied 2026-12-03/.test(String(cell('G6'))) && /Status Outreach Sent kept/.test(res[5]), 'Outreach Sent, no date: Applied Date added, Status kept');
ok(!cell('D7') && !cell('E7') && String(cell('F7')) === 'Apply' && /already has Applied Date 2026-11-24; kept \(Status Shortlisted\), pick mark removed/.test(res[6]), 'Shortlisted with a typed date: date and Status kept, only the mark removed');
ok(/^not a Pipeline row/.test(res[99]) && /not a Pipeline ID/.test(res.x), 'unknown IDs are listed and change nothing');
const prev = (await run('applied_match.js', { 'Applied Start': [S], 'Applied Pipeline': [pipeline] }, { ...cfg, inbox: { ...cfg.inbox, write: false } }))[0];
ok(!prev.cells.length && prev.write === false && prev.planned > 0, 'inbox.write off: nothing written (preview)');
// read-back: apply the cells to a copy, then one cell left out = that ID flagged
const after = JSON.parse(JSON.stringify(pipeline));
const colOf = a => a.charCodeAt(0) - 65, rowOf = a => Number(a.slice(1)) - 1;
for (const c of mt.cells) after.values[rowOf(c.address)][colOf(c.address)] = c.values[0][0];
const rp = JSON.parse((await run('applied_reply.js', { 'Applied Match': [mt], 'Applied Read Back': [after] }, cfg))[0].page);
ok(rp.done && !rp.write_errors.length && rp.cells === mt.cells.length && rp.results.length === 8, 'read-back: every written cell matches; a result per ID');
const half = JSON.parse(JSON.stringify(after)); half.values[1][4] = 'Shortlisted';
const rp2 = JSON.parse((await run('applied_reply.js', { 'Applied Match': [mt], 'Applied Read Back': [half] }, cfg))[0].page);
ok(rp2.write_errors.join() === 'E2' && /read-back failed/.test(rp2.results.find(r => r.id === '1').result), 'read-back: a cell that did not stick is named and its ID flagged');

// the local server
process.env.REFRESH_NOTES_TOKEN_FILE = new URL('../test/build/.applied_token', import.meta.url).pathname;
fs.mkdirSync(new URL('../test/build/', import.meta.url), { recursive: true });
fs.writeFileSync(process.env.REFRESH_NOTES_TOKEN_FILE, TOKEN);
const { handle } = await import('../tools/refresh_notes_server.mjs');
let asked = null;
const fake = async (url, o) => { asked = { url, tok: o.headers['X-Agent-Token'] }; return { ok: true, status: 200, text: async () => JSON.stringify(rp) }; };
const [code, text] = await handle('/mark-applied?date=2026-12-03&ids=1,2', fake);
ok(code === 200 && /^done\n\nMarked applied on 2026-12-03:\n1 Harbor Analytics - Revenue Operations Analyst -> Applied 2026-12-03/.test(text) && asked.tok === TOKEN && /webhook\/mark-applied-data\?date=2026-12-03&ids=1%2C2/.test(asked.url), 'server: calls the webhook with the token header and answers in plain text');
ok((await handle('/mark-applied?date=2026-12-03&ids=1', async () => { throw new Error('ECONNREFUSED'); }))[0] === 502 && (await handle('/mark-applied?ids=1'))[0] === 400 && (await handle('/mark-applied?date=2026-12-03'))[0] === 400, 'server: workflow not reachable = 502, nothing marked; no date or no IDs = 400');
fs.rmSync(process.env.REFRESH_NOTES_TOKEN_FILE, { force: true });

// the workflow branch
const wf = JSON.parse(fs.readFileSync(new URL('../workflow/job_search_agent.json', import.meta.url), 'utf8')); { const l = JSON.parse(fs.readFileSync(new URL('../workflow/job_search_agent_links.json', import.meta.url), 'utf8')); wf.nodes.push(...l.nodes); Object.assign(wf.connections, l.connections); }   // item 24b: the local links workflow
const N = n => wf.nodes.find(x => x.name === n);
ok(N('Mark Applied Link') && N('Mark Applied Link').parameters.path === 'mark-applied-data' && N('Applied Read Back') && N('Write Applied Cells') && N('Applied Config'), 'workflow: webhook /mark-applied-data, its own Config, cell writes and a read-back');
ok((wf.connections['Write Applied Cells'].main[0] || []).some(x => x.node === 'Applied Settle') && (wf.connections['Applied Settle'].main[0] || []).some(x => x.node === 'Applied Read Back') && N('Applied Settle').parameters.amount >= 3, 'workflow: the read-back follows the writes after a short wait (Applied Settle)');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
