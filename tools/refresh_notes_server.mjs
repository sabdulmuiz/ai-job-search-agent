// The "Refresh notes" link: http://localhost:5681/refresh-notes?date=YYYY-MM-DD
// Prompt 2 (private/Applications/chrome_prompts.md) opens it before sending LinkedIn notes. Listens on 127.0.0.1 only, so
// nothing outside this Mac can reach it. For that day's notes.md (private/Applications/<date>/notes.md) it:
//   1. reads the Pipeline IDs of the entries,
//   2. asks the workflow's own webhook (n8n on localhost, with the private token from ~/.job-search-agent/token in a header) to
//      check those rows and Outlook for application confirmations; a pick row before Applied with a matching confirmation
//      becomes Applied there (inbox tracking's rules),
//   3. rewrites each entry's "When:" line: READY (Applied), WAIT (not applied yet) or SKIP (<status>); nothing else changes,
//   4. answers with a short plain page: "done" and company -> READY / WAIT / SKIP.
// No paid calls, nothing sent. If the workflow can't be reached, notes.md is left as it is and the page says why.
// The same server also serves the Mark Sent link, /mark-sent (see handleMark), the Mark Applied link, /mark-applied (handleApplied),
// and since 3 Dec 2026 eve /followups-due (handleFollowups, read only) and /log-outreach (handleLog);
// since 6 Dec 2026 /set-status (handleStatus).
// Kept running by the LaunchAgent tools/catchup/install_refresh_notes.sh installs.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseNotes, rewriteWhen, okDate, plainPage, markPage, appliedPage, followupsPage, logPage, statusPage } from './refresh_notes_lib.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.REFRESH_NOTES_PORT || 5681);
const N8N = process.env.REFRESH_NOTES_N8N || 'http://127.0.0.1:5678/webhook/refresh-notes-data';
const N8N_MARK = process.env.MARK_SENT_N8N || 'http://127.0.0.1:5678/webhook/mark-sent-data';
const N8N_APPLIED = process.env.MARK_APPLIED_N8N || 'http://127.0.0.1:5678/webhook/mark-applied-data';
const N8N_FOLLOWUPS = process.env.FOLLOWUPS_N8N || 'http://127.0.0.1:5678/webhook/followups-due-data';
const N8N_LOG = process.env.LOG_OUTREACH_N8N || 'http://127.0.0.1:5678/webhook/log-outreach-data';
const N8N_STATUS = process.env.SET_STATUS_N8N || 'http://127.0.0.1:5678/webhook/set-status-data';
// after a link that wrote to the tracker, the As Of date (the day the Dashboard and Pipeline formulas count
// from) is set to today. Its result never changes the link's own page.
const N8N_ASOF = process.env.AS_OF_N8N || 'http://127.0.0.1:5678/webhook/as-of-data';
export const touchAsOf = async (fetchFn = fetch) => {
  const token = readToken();
  if (!token) return false;
  try { const r = await fetchFn(N8N_ASOF, { headers: { 'X-Agent-Token': token }, signal: AbortSignal.timeout(60000) }); return !!(r && r.ok); } catch (e) { return false; }
};
const WRITE_LINKS = ['/mark-sent', '/mark-applied', '/log-outreach', '/refresh-notes', '/set-status'];
const APPS = process.env.REFRESH_NOTES_DIR || path.join(REPO, 'private', 'Applications');
const TOKEN_FILE = process.env.REFRESH_NOTES_TOKEN_FILE || path.join(os.homedir(), '.job-search-agent', 'token');
const log = (...a) => console.log(new Date().toISOString(), ...a);

const send = (res, code, text) => { res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(text); };

const readToken = () => { try { return fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch (e) { return ''; } };

// The Mark Sent link: http://localhost:5681/mark-sent?date=YYYY-MM-DD&ids=83,90 (the Linked Pipeline
// IDs of the notes the user sent). Prompt 2 step 5 opens it. The workflow fills Date Sent (only when empty) and moves the Pipeline row
// through the Outreach sync. The contact's name comes from that day's notes.md when there is one. notes.md is not changed.
export const handleMark = async (u, fetchFn = fetch) => {
  const date = u.searchParams.get('date') || '';
  if (!okDate(date)) return [400, 'not done: date must be YYYY-MM-DD\n'];
  const ids = String(u.searchParams.get('ids') || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!ids.length) return [400, 'not done: give the Linked Pipeline IDs, e.g. ids=83,90\n'];
  const names = {};
  const file = path.join(APPS, date, 'notes.md');
  if (fs.existsSync(file)) for (const e of parseNotes(fs.readFileSync(file, 'utf8'))) if (e.id && e.name && !names[e.id]) names[e.id] = e.name;
  const token = readToken();
  if (!token) return [503, 'not done: no private token on this Mac (run tools/catchup/install_catchup.sh); nothing marked\n'];
  let data;
  try {
    const r = await fetchFn(`${N8N_MARK}?date=${encodeURIComponent(date)}&ids=${encodeURIComponent(ids.join(','))}&names=${encodeURIComponent(JSON.stringify(names))}`,
      { headers: { 'X-Agent-Token': token }, signal: AbortSignal.timeout(120000) });
    data = JSON.parse(await r.text());
    if (!r.ok || !data.done) return [502, `not done: the workflow said ${r.status} ${data.why || ''}; nothing marked\n`];
  } catch (e) { return [502, `not done: the workflow could not be reached (${String(e.message || e).slice(0, 80)}); nothing marked\n`]; }
  const extra = [...(data.changes || []).map(c => 'Tracker: ' + c),
    ...((data.write_errors || []).length ? [`Tracker write failed for ${data.write_errors.length} cell(s): check those rows.`] : []),
    ...(data.write === false ? ['Preview only: inbox writing is off in Config, so nothing was written.'] : [])];
  log(`mark sent ${date}: ${ids.length} ids, ${(data.changes || []).length} tracker changes`);
  return [200, markPage(date, data.results || [], extra)];
};

// The Mark Applied link: http://localhost:5681/mark-applied?date=YYYY-MM-DD&ids=198,211 (Pipeline IDs the user
// applied to). The daily-applications skill (Chrome or desktop chat) opens it. The workflow sets Applied Date = date and Status
// Applied on a Shortlisted row with no Applied Date (a row already Applied or later gets only an empty Applied Date), adds
// "Applied <date>" to Notes, removes the APPLY TODAY / PICK mark, and reads every cell back.
export const handleApplied = async (u, fetchFn = fetch) => {
  const date = u.searchParams.get('date') || '';
  if (!okDate(date)) return [400, 'not done: date must be YYYY-MM-DD\n'];
  const ids = String(u.searchParams.get('ids') || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!ids.length) return [400, 'not done: give the Pipeline IDs, e.g. ids=198,211\n'];
  const token = readToken();
  if (!token) return [503, 'not done: no private token on this Mac (run tools/catchup/install_catchup.sh); nothing marked\n'];
  let data;
  try {
    const r = await fetchFn(`${N8N_APPLIED}?date=${encodeURIComponent(date)}&ids=${encodeURIComponent(ids.join(','))}`, { headers: { 'X-Agent-Token': token }, signal: AbortSignal.timeout(180000) });
    data = JSON.parse(await r.text());
    if (!r.ok || !data.done) return [502, `not done: the workflow said ${r.status} ${data.why || ''}; nothing marked\n`];
  } catch (e) { return [502, `not done: the workflow could not be reached (${String(e.message || e).slice(0, 80)}); nothing marked\n`]; }
  const extra = [...((data.write_errors || []).length ? [`Tracker read-back failed for ${data.write_errors.length} cell(s) (${data.write_errors.join(', ')}): check those rows.`] : []),
    ...(data.write === false ? ['Preview only: inbox writing is off in Config, so nothing was written.'] : [`${data.cells || 0} cell(s) written and read back.`])];
  log(`mark applied ${date}: ${ids.length} ids, ${data.cells || 0} cells`);
  return [200, appliedPage(date, data.results || [], extra)];
};

// http://localhost:5681/followups-due?date=YYYY-MM-DD, read only: A) Outreach follow-ups due by the date,
// B) applied roles with no outreach yet, each with a draft. Nothing is written anywhere.
export const handleFollowups = async (u, fetchFn = fetch) => {
  const date = u.searchParams.get('date') || '';
  if (!okDate(date)) return [400, 'not done: date must be YYYY-MM-DD\n'];
  const token = readToken();
  if (!token) return [503, 'not done: no private token on this Mac (run tools/catchup/install_catchup.sh)\n'];
  let data;
  try {
    const r = await fetchFn(`${N8N_FOLLOWUPS}?date=${encodeURIComponent(date)}`, { headers: { 'X-Agent-Token': token }, signal: AbortSignal.timeout(120000) });
    data = JSON.parse(await r.text());
    if (!r.ok || !data.done) return [502, `not done: the workflow said ${r.status} ${data.why || ''}\n`];
  } catch (e) { return [502, `not done: the workflow could not be reached (${String(e.message || e).slice(0, 80)})\n`]; }
  log(`followups due ${date}: ${(data.due || []).length} due, ${(data.none || []).length} with no outreach`);
  return [200, followupsPage(date, data.due || [], data.none || [], data.pending || [])];
};
// http://localhost:5681/log-outreach?date=&pid=&type=Note|Alumni referral|Follow-up&name=&title=&profile=
// &sent_as=invitation|message&row=&note= : one LinkedIn contact reached by hand, written to Outreach (and Pipeline) and read back.
export const handleLog = async (u, fetchFn = fetch) => {
  const g = k => String(u.searchParams.get(k) || '').trim();
  const q = { date: g('date'), pid: g('pid'), type: g('type'), name: g('name'), title: g('title'), profile: g('profile'), sent_as: g('sent_as'), row: g('row'), note: g('note') };
  if (!okDate(q.date)) return [400, 'not done: date must be YYYY-MM-DD\n'];
  if (!/^\d{1,6}$/.test(q.pid)) return [400, 'not done: pid must be the Linked Pipeline ID\n'];
  if (!['note', 'alumni referral', 'follow-up'].includes(q.type.toLowerCase())) return [400, 'not done: type must be Note, Alumni referral or Follow-up\n'];
  if (!['invitation', 'message'].includes(q.sent_as.toLowerCase())) return [400, 'not done: sent_as must be invitation or message\n'];
  const token = readToken();
  if (!token) return [503, 'not done: no private token on this Mac (run tools/catchup/install_catchup.sh); nothing logged\n'];
  let data;
  try {
    const qs = Object.entries(q).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    const r = await fetchFn(`${N8N_LOG}?${qs}`, { headers: { 'X-Agent-Token': token }, signal: AbortSignal.timeout(120000) });
    data = JSON.parse(await r.text());
    if (!r.ok || !data.done) return [r.status === 400 || r.status === 409 ? r.status : 502, `not done: ${data.why || 'the workflow said ' + r.status}\n`];
  } catch (e) { return [502, `not done: the workflow could not be reached (${String(e.message || e).slice(0, 80)}); nothing logged\n`]; }
  const extra = [...(data.added ? [`Added as ${data.added}.`] : []),
    ...((data.write_errors || []).length ? [`Tracker read-back failed for ${data.write_errors.join(', ')}: check those rows.`] : []),
    ...(data.write === false ? ['Preview only: inbox writing is off in Config, so nothing was written.'] : [`${data.cells || 0} cell(s) written${data.added ? ' and one row added' : ''}${(data.write_errors || []).length ? '' : ', all read back'}.`])];
  log(`log outreach ${q.date}: pid ${q.pid} ${q.type}`);
  return [200, logPage({ ...q, type: data.type || q.type }, data.results || [], extra)];
};

// http://localhost:5681/set-status?date=YYYY-MM-DD&ids=198,211&status=<Status>&by=you|chat|planner&note=...
// [&park=1][&force=1]: one status from the Status drop-down for the given Pipeline rows (the planner confirms inbox proposals this way).
// The workflow refuses anything else, writes a Notes line "<Status> <date> (set by <by>: <note>)" and reads every cell back.
export const STATUSES = ['Shortlisted', 'Applied', 'Outreach Sent', 'Replied', 'Screening', 'Interview 1', 'Interview 2+', 'Case / Task', 'Offer', 'Rejected', 'Ghosted', 'Withdrawn', 'Expired', 'Not accepting applications'];
export const handleStatus = async (u, fetchFn = fetch) => {
  const g = k => String(u.searchParams.get(k) || '').trim();
  const q = { date: g('date'), ids: g('ids'), status: g('status'), by: g('by'), note: g('note'), park: g('park'), force: g('force') };
  if (!okDate(q.date)) return [400, 'not done: date must be YYYY-MM-DD\n'];
  const ids = q.ids.split(',').map(s => s.trim()).filter(Boolean);
  if (!ids.length) return [400, 'not done: give the Pipeline IDs, e.g. ids=198,211\n'];
  const st = STATUSES.find(s => s.toLowerCase() === q.status.toLowerCase());
  if (!st) return [400, `not done: status must be one of the Status drop-down's values:\n${STATUSES.map(s => '  ' + s).join('\n')}\n`];
  const by = ['you', 'chat', 'planner'].find(b => b.toLowerCase() === q.by.toLowerCase());
  if (!by) return [400, 'not done: by must be you, chat or planner\n'];
  const token = readToken();
  if (!token) return [503, 'not done: no private token on this Mac (run tools/catchup/install_catchup.sh); nothing changed\n'];
  let data;
  try {
    const qs = Object.entries({ ...q, ids: ids.join(','), status: st, by }).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    const r = await fetchFn(`${N8N_STATUS}?${qs}`, { headers: { 'X-Agent-Token': token }, signal: AbortSignal.timeout(180000) });
    data = JSON.parse(await r.text());
    if (!r.ok || !data.done) return [r.status === 400 ? 400 : 502, `not done: ${data.why || 'the workflow said ' + r.status}; nothing changed\n`];
  } catch (e) { return [502, `not done: the workflow could not be reached (${String(e.message || e).slice(0, 80)}); nothing changed\n`]; }
  const extra = [...((data.write_errors || []).length ? [`Tracker read-back failed for ${data.write_errors.length} cell(s) (${data.write_errors.join(', ')}): check those rows.`] : []),
    ...(data.write === false ? ['Preview only: inbox writing is off in Config, so nothing was written.'] : [`${data.cells || 0} cell(s) written and read back.`])];
  log(`set status ${q.date}: ${ids.length} ids -> ${st} (by ${by}), ${data.cells || 0} cells`);
  return [200, statusPage(q.date, st, data.results || [], extra)];
};

export const handle = async (url, fetchFn = fetch) => {
  const res = await handleLink(url, fetchFn);
  const u = new URL(url, 'http://127.0.0.1');
  if (res[0] === 200 && WRITE_LINKS.includes(u.pathname) && fetchFn === fetch) touchAsOf().catch(() => {});   // not awaited; never with a test's fetch
  return res;
};
const handleLink = async (url, fetchFn = fetch) => {
  const u = new URL(url, 'http://127.0.0.1');
  if (u.pathname === '/mark-sent') return handleMark(u, fetchFn);
  if (u.pathname === '/mark-applied') return handleApplied(u, fetchFn);
  if (u.pathname === '/followups-due') return handleFollowups(u, fetchFn);
  if (u.pathname === '/log-outreach') return handleLog(u, fetchFn);
  if (u.pathname === '/set-status') return handleStatus(u, fetchFn);
  if (u.pathname !== '/refresh-notes') return [404, 'not found\n'];
  const date = u.searchParams.get('date') || '';
  if (!okDate(date)) return [400, 'not done: date must be YYYY-MM-DD\n'];
  const file = path.join(APPS, date, 'notes.md');
  if (!fs.existsSync(file)) return [404, `not done: no notes.md for ${date}\n`];
  const md = fs.readFileSync(file, 'utf8');
  const ids = [...new Set(parseNotes(md).map(e => e.id).filter(Boolean))];
  if (!ids.length) return [200, `done\n\nNo entries with a Pipeline ID in notes.md for ${date}; nothing to check.\n`];
  const token = readToken();
  if (!token) return [503, 'not done: no private token on this Mac (run tools/catchup/install_catchup.sh); notes.md unchanged\n'];
  let data;
  try {
    const r = await fetchFn(`${N8N}?date=${encodeURIComponent(date)}&ids=${ids.join(',')}`, { headers: { 'X-Agent-Token': token }, signal: AbortSignal.timeout(180000) });
    data = JSON.parse(await r.text());
    if (!r.ok || !data.done) return [502, `not done: the workflow said ${r.status} ${data.why || ''}; notes.md unchanged\n`];
  } catch (e) { return [502, `not done: the workflow could not be reached (${String(e.message || e).slice(0, 80)}); notes.md unchanged\n`]; }
  const verdicts = Object.fromEntries((data.picks || []).map(p => [String(p.id), p.when]));
  const { md: next, changed } = rewriteWhen(md, verdicts);
  if (next !== md) { const tmp = file + '.tmp'; fs.writeFileSync(tmp, next); fs.renameSync(tmp, file); }
  const extra = [
    ...(data.changes || []).map(c => 'Tracker: ' + c),
    ...(data.write_errors || []).length ? [`Tracker write failed for ${data.write_errors.length} cell(s); those rows keep their old status.`] : [],
    changed.length ? `notes.md: ${changed.length} When line(s) updated.` : 'notes.md: no change.'
  ];
  log(`refresh ${date}: ${ids.length} entries, ${changed.length} changed, ${(data.changes || []).length} tracker changes`);
  return [200, plainPage(date, data.picks || [], extra)];
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = http.createServer(async (req, res) => {
    // only this Mac: the socket is bound to 127.0.0.1, and a page that names another host (DNS rebinding) is refused
    const host = String(req.headers.host || '').replace(/:\d+$/, '');
    if (!['localhost', '127.0.0.1'].includes(host)) return send(res, 403, 'not allowed\n');
    if (req.method !== 'GET') return send(res, 405, 'GET only\n');
    try { const [code, text] = await handle(req.url); send(res, code, text); } catch (e) { log('error', e); send(res, 500, 'not done: error; notes.md unchanged\n'); }
  });
  server.listen(PORT, '127.0.0.1', () => log(`refresh notes link on http://localhost:${PORT}/refresh-notes?date=YYYY-MM-DD`));
}
