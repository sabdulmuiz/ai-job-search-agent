// the posting-text queue. The run writes text_queue.json in files_dir: open Shortlisted rows whose
// posting text the agent does not have. Two readers fill it, at most text_queue.daily_max pages a day between them, one at a time,
// gap_s apart, and both stop for the day at any warning, sign-in wall, bot check or 429 (state in text_queue_state.json):
//   - the 07:31 browser reader (tools/browser_reader.mjs) reads entries whose reader is "browser" (a page other than LinkedIn),
//     logged out, with the honest User-Agent;
//   - the 09:00 review (fallback: the 10:11 fix task, for what is still queued) reads entries whose reader is "chrome" (LinkedIn only)
//     in the user's signed-in Chrome (Claude in Chrome), read only; also, the same day, a Glassdoor or Indeed page (chrome_hosts) the
//     browser reader could not read (`fail`, below).
// a stop is per reader (a block the logged-out browser meets does not stop the signed-in Chrome read, nor the other
// way round); the daily cap stays shared. Entries whose id starts "src:" are job-board roles not in Pipeline yet (Glassdoor, Indeed);
// their text is saved under "id:src:..." and the next run scores them.
// a third reader, "planner": the planner's 09:30 review reads the same signed-in entries as "chrome" (LinkedIn,
//   and the Glassdoor or Indeed pages the browser reader failed on) in the Claude app's built-in browser on the user's own session, when
//   Claude in Chrome was not reachable at 09:00. It has its own stop and its own failed list, and shares the daily cap.
//   Works from any shell on the Mac (no Claude Code paths or environment): sqlite3 is found at /usr/bin when not on PATH.
// Every text read goes into pick_texts.json by Pipeline ID (from: browser or chrome); the next run's pick re-score checks a UK row
// from it, and private/uk_recheck.mjs (fix task) can check it the same day.
//   node tools/text_queue.mjs list [--reader chrome|planner|browser] [--json]   what is left today (the daily cap and a stop applied)
//   node tools/text_queue.mjs save <id> <text file> --from chrome|planner|browser [--link <url>]
//   node tools/text_queue.mjs stop "<why>" [--reader chrome|planner|browser]    stop for the day (a warning, sign-in wall, bot check or 429)
//   node tools/text_queue.mjs fail <id> "<why>" [--reader planner]              could not read it (browser: a Glassdoor or Indeed page then goes to Chrome)
//   node tools/text_queue.mjs status
//   node tools/text_queue.mjs closed <id> "<evidence>" [--reader chrome|planner|browser]   the posting is closed: off every reader's list
//   node tools/text_queue.mjs drop [--date YYYY-MM-DD]    save the planner's drop folder (below) with --from planner, then move each file to done/
// a reader that finds a queued posting closed marks it `closed` (text_queue_closed.json in
// files_dir, kept 30 days): no reader lists it again, whatever the next run's queue says. The planner's shell (a Linux VM with the repo
// mounted, no sqlite3, no n8n) cannot save: it writes private/agent_inbox/planner_texts/<date>/<id>.txt, first line "URL: <link>", then
// the job text; the 10:11 fix task runs `drop` first in its step B5 (same cap, stops and run check as save).
// --dir <files_dir> overrides the files folder (tests); the default is the configured workflow's sponsor_check.files_dir.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const READERS = ['chrome', 'planner', 'browser'];
export const SIGNED_IN = ['chrome', 'planner'];   // both read the entries whose reader is "chrome"
export const QUEUE_DEFAULTS = { daily_max: 40, linkedin_max: 30, gap_s: [10, 20], chrome_hosts: ['glassdoor', 'indeed', 'bayt', 'gulftalent', 'naukrigulf'] };
export const STOP_WORDS = /\b(?:sign in|sign up|join now|log in to|security verification|let'?s do a quick security check|captcha|are you a human|unusual activity|too many requests|429|access denied|temporarily restricted|warning)\b/i;

const readJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJ = (f, o) => { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(o)); fs.renameSync(t, f); };
export const todayPkt = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

export function configOf() {
  const wf = readJ(path.join(ROOT, 'private/job_search_agent_configured.json'), null);
  const node = wf && wf.nodes.find(n => n.name === 'Config');
  const code = node ? node.parameters.jsCode || '' : '';
  const dir = (code.match(/files_dir:\s*'([^']+)'/) || [])[1] || '';
  const tq = (code.match(/text_queue:\s*\{([^}]*)\}/) || [])[1] || '';
  const num = (k, d) => Number((tq.match(new RegExp(k + ':\\s*(\\d+)')) || [])[1] || d);
  const gap = (tq.match(/gap_s:\s*\[(\d+),\s*(\d+)\]/) || []).slice(1).map(Number);
  const hosts = ((tq.match(/chrome_hosts:\s*\[([^\]]*)\]/) || [])[1] || '').match(/'[^']+'/g);
  return { dir, daily_max: num('daily_max', QUEUE_DEFAULTS.daily_max), linkedin_max: num('linkedin_max', QUEUE_DEFAULTS.linkedin_max), gap_s: gap.length === 2 ? gap : QUEUE_DEFAULTS.gap_s,
    chrome_hosts: hosts ? hosts.map(h => h.slice(1, -1)) : QUEUE_DEFAULTS.chrome_hosts };
}

// today's state: pages read (by reader), and a stop with its reason; a new day starts empty
export function stateOf(dir, day = todayPkt()) {
  const s = readJ(path.join(dir, 'text_queue_state.json'), {});
  return s.date === day ? { stops: {}, failed: {}, ...s } : { date: day, read: 0, by: {}, stopped: '', stopped_by: '', stops: {}, failed: {}, log: [] };
}
// a stop for one reader (or, from older state files, for both)
export const stoppedFor = (state, reader = '') => (state.stopped && !state.stopped_by ? state.stopped : '') || (reader ? (state.stops || {})[reader] || (state.stopped_by === reader ? state.stopped : '') : '');
// a page on a job board whose logged-out read failed today: the signed-in Chrome may read it (chrome_hosts)
export const chromeFallback = (q, state, hosts = QUEUE_DEFAULTS.chrome_hosts) => q.reader === 'browser' && !!(state.failed || {})[String(q.id)]
  && hosts.some(h => new RegExp('(^|\\.)' + h + '\\.', 'i').test(String(q.link || '').replace(/^https?:\/\//i, '').split('/')[0]));
export const readerOf = (q, state, hosts) => chromeFallback(q, state, hosts) ? 'chrome' : q.reader;
const saveState = (dir, s) => writeJ(path.join(dir, 'text_queue_state.json'), s);
// closed postings (any reader), kept closed_keep_days; { id: { date, why, reader } }
export const CLOSED_KEEP_DAYS = 30;
export function closedOf(dir, day = todayPkt()) {
  const c = readJ(path.join(dir, 'text_queue_closed.json'), {}), lim = new Date(Date.parse(day) - CLOSED_KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  return Object.fromEntries(Object.entries(c).filter(([, v]) => v && String(v.date || '') >= lim));
}
export const closeEntry = (closed, id, why, reader = '', day = todayPkt()) => ({ ...closed, [String(id)]: { date: day, why: String(why || 'closed').slice(0, 200), reader } });
// the planner's drop file: "URL: <link>" on the first line, then the job text
export function parseDrop(raw) {
  const t = String(raw || '').replace(/\r/g, ''), m = t.match(/^\s*URL:\s*(\S+)[^\n]*\n/i);
  return { link: m ? m[1] : '', text: (m ? t.slice(m[0].length) : t).trim() };
}

// a page's host (linkedin, glassdoor, a company's own site ...) for the per-host counts and the LinkedIn cap
export const hostKey = link => { const h = String(link || '').replace(/^https?:\/\//i, '').split('/')[0].toLowerCase().replace(/^www\./, '');
  const m = h.match(/(linkedin|glassdoor|indeed|bayt|gulftalent|naukrigulf|greenhouse|lever|ashbyhq|workable|myworkdayjobs|smartrecruiters)\./); return m ? m[1] : (h || 'unknown'); };
const isLi = q => q.reader !== 'browser' && /linkedin\./i.test(String(q.linkedin || q.link || ''));
export const liRead = state => Object.values(state.hosts || {}).reduce((a, h) => a + (Number((h || {}).linkedin) || 0), 0);
// pages read today per reader and per host, and alert roles the run left out of the queue because of source_max
export function readReport(state, queue = {}) {
  const lines = [`Posting-text queue ${state.date}: ${Number(state.read) || 0} pages read`];
  for (const [r, n] of Object.entries(state.by || {})) lines.push(`- ${r}: ${n} (${Object.entries((state.hosts || {})[r] || {}).map(([h, k]) => `${h} ${k}`).join(', ') || 'hosts not recorded'})`);
  lines.push(`- alert roles left out of the queue by the cap (source_max): ${Number(queue.src_capped) || 0}`);
  return lines.join('\n');
}
// what is left to read today: queue rows with no text yet in pick_texts.json, for one reader, within the daily cap; none after a stop
export function leftToday({ queue, store, state, reader = '', dailyMax = QUEUE_DEFAULTS.daily_max, linkedinMax = QUEUE_DEFAULTS.linkedin_max, minChars = 300, hosts = QUEUE_DEFAULTS.chrome_hosts, closed = {} }) {
  if (stoppedFor(state, reader) || (state.stopped && !state.stopped_by)) return [];
  const room = Math.max(0, dailyMax - (Number(state.read) || 0));
  const has = id => String((store['id:' + id] || {}).jd || '').length >= minChars;
  const failedBrowser = q => reader === 'browser' && (state.failed || {})[String(q.id)];   // the browser reader does not try a failed page again today
  const failedPlanner = q => reader === 'planner' && ((state.failed_by || {}).planner || {})[String(q.id)];
  const want = reader === 'planner' ? 'chrome' : reader;   // the planner reads the signed-in entries
  return (queue.rows || []).map(q => ({ ...q, reader: readerOf(q, state, hosts) }))
    .filter(q => !has(q.id) && !(closed || {})[String(q.id)] && (!want || q.reader === want) && !failedBrowser(q) && !failedPlanner(q) && (reader || !stoppedFor(state, q.reader)))
    // LinkedIn pages at most linkedin_max a day (inside daily_max)
    .filter((q, i, arr) => !isLi(q) || arr.slice(0, i + 1).filter(isLi).length <= Math.max(0, linkedinMax - liRead(state))).slice(0, room);
}
export const failState = (state, id, why, reader = 'browser') => reader === 'browser'
  ? { ...state, failed: { ...(state.failed || {}), [String(id)]: String(why || 'not read').slice(0, 160) } }
  : { ...state, failed_by: { ...(state.failed_by || {}), [reader]: { ...((state.failed_by || {})[reader] || {}), [String(id)]: String(why || 'not read').slice(0, 160) } } };

// the text saved for one row (pick_texts.json format), and the state after it
export function saveText({ store, state, id, text, from, link = '', day = todayPkt(), company = '', role = '' }) {
  const t = String(text || '').replace(/\r/g, '').trim();
  if (t.length < 300) throw new Error(`text too short (${t.length} characters): not saved`);
  if (STOP_WORDS.test(t.slice(0, 300)) && t.length < 1500) throw new Error('looks like a sign-in or warning page: not saved; stop for the day');
  const prev = store['id:' + id] || {};
  const next = { ...store, ['id:' + id]: { jd: t.slice(0, 20000), date: day, company: prev.company || company, role: prev.role || role, from, link } };
  const host = hostKey(link), hosts = { ...(state.hosts || {}) }; hosts[from] = { ...(hosts[from] || {}), [host]: ((hosts[from] || {})[host] || 0) + 1 };
  const st = { ...state, read: (Number(state.read) || 0) + 1, hosts, by: { ...state.by, [from]: ((state.by || {})[from] || 0) + 1 }, log: [...(state.log || []), { id: String(id), from, at: new Date().toISOString() }] };
  return { store: next, state: st };
}

export const stopState = (state, why, reader = '') => reader
  ? { ...state, stops: { ...(state.stops || {}), [reader]: String(why || 'stopped') }, stopped_at: new Date().toISOString() }
  : { ...state, stopped: String(why || 'stopped'), stopped_by: '', stopped_at: new Date().toISOString() };

// sqlite3 from PATH, else macOS's own: a shell outside Claude Code may not have Anaconda's on PATH. No sqlite3 at all = treated as a run going.
export const SQLITE = (() => { for (const b of ['sqlite3', '/usr/bin/sqlite3', '/opt/anaconda3/bin/sqlite3']) { try { execFileSync(b, ['-version'], { stdio: 'ignore' }); return b; } catch {} } return ''; })();
const running = () => { if (!SQLITE) return 1; try { return Number(execFileSync(SQLITE, [path.join(process.env.HOME, '.n8n/database.sqlite'), "select count(*) from execution_entity where status in ('running','new','waiting')"]).toString().trim()); } catch { return 1; } };

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = process.argv.slice(2), cmd = a[0];
  const opt = (k, d) => { const i = a.indexOf(k); return i > 0 ? a[i + 1] : d; };
  const C = configOf(), dir = opt('--dir', C.dir);
  if (!dir) { console.error('no files_dir: run node private/configure_workflow.mjs first, or pass --dir'); process.exit(2); }
  const qF = path.join(dir, 'text_queue.json'), pF = path.join(dir, 'pick_texts.json');
  const queue = readJ(qF, { rows: [] }), state = stateOf(dir);
  if (cmd === 'list' || cmd === 'status') {
    const store = readJ(pF, {});
    const left = leftToday({ queue, store, state, reader: opt('--reader', ''), dailyMax: C.daily_max, linkedinMax: C.linkedin_max, hosts: C.chrome_hosts, closed: closedOf(dir) });
    const stops = { ...(state.stopped ? { all: state.stopped } : {}), ...(state.stops || {}) };
    if (a.includes('--json')) console.log(JSON.stringify({ date: state.date, read: state.read, daily_max: C.daily_max, gap_s: C.gap_s, stopped: state.stopped, stops, failed: state.failed, left }, null, 1));
    else {
      console.log(`queue ${queue.date || '-'}: ${(queue.rows || []).length} rows (${(queue.rows || []).filter(q => String(q.id).startsWith('src:')).length} job-board roles not in Pipeline yet); today ${state.read} of ${C.daily_max} read${Object.keys(stops).length ? `; STOPPED: ${Object.entries(stops).map(([k, v]) => `${k}: ${v}`).join('; ')}` : ''}`);
      for (const q of left) console.log(`${q.id}\t${q.reader}\t${q.market}\t${q.age_days ?? '?'}d\t${q.company} - ${q.role}\t${q.reader === 'chrome' ? (q.linkedin || q.link) : q.link}${q.uk ? '\tUK' : ''}`);
    }
  } else if (cmd === 'save') {
    const id = a[1], file = a[2], from = opt('--from', '');
    if (!id || !file || !READERS.includes(from)) { console.error('usage: save <id> <text file> --from chrome|planner|browser'); process.exit(2); }
    if (opt('--reader', '') && !READERS.includes(opt('--reader', ''))) { console.error('reader: chrome, planner or browser'); process.exit(2); }
    if (running()) { console.error(SQLITE ? 'an n8n run is going: wait for it (pick_texts.json is rewritten at its end)' : 'sqlite3 not found: cannot check whether an n8n run is going; not saved'); process.exit(3); }
    if (stoppedFor(state, from)) { console.error(`stopped for today: ${stoppedFor(state, from)}`); process.exit(4); }
    if ((Number(state.read) || 0) >= C.daily_max) { console.error(`daily cap reached (${C.daily_max})`); process.exit(4); }
    const store = readJ(pF, {}), q = (queue.rows || []).find(r => String(r.id) === String(id)) || {};
    try {
      const r = saveText({ store, state, id, text: fs.readFileSync(file, 'utf8'), from, link: opt('--link', q.linkedin || q.link || ''), company: q.company || '', role: q.role || '' });
      writeJ(pF, r.store); saveState(dir, r.state);
      console.log(`saved ${id} (${r.store['id:' + id].jd.length} characters, from ${from}); today ${r.state.read} of ${C.daily_max}`);
    } catch (e) { console.error(e.message); process.exit(5); }
  } else if (cmd === 'report') {
    console.log(readReport(state, queue));
  } else if (cmd === 'stop') {
    saveState(dir, stopState(state, a[1], opt('--reader', ''))); console.log(`stopped for today${opt('--reader', '') ? ' (' + opt('--reader', '') + ' reader)' : ''}: ${a[1]}`);
  } else if (cmd === 'fail') {
    if (!a[1]) { console.error('usage: fail <id> "<why>"'); process.exit(2); }
    const fr = opt('--reader', 'browser'); if (!READERS.includes(fr)) { console.error('reader: chrome, planner or browser'); process.exit(2); }
    saveState(dir, failState(state, a[1], a[2], fr)); console.log(`not read by the ${fr} reader: ${a[1]}`);
  } else if (cmd === 'closed') {
    if (!a[1]) { console.error('usage: closed <id> "<evidence>" [--reader chrome|planner|browser]'); process.exit(2); }
    const cl = closeEntry(closedOf(dir), a[1], a[2], opt('--reader', ''));
    writeJ(path.join(dir, 'text_queue_closed.json'), cl); console.log(`closed: ${a[1]} (off every reader's list for ${CLOSED_KEEP_DAYS} days)`);
  } else if (cmd === 'drop') {
    const day = opt('--date', todayPkt()), dd = path.join(opt('--drop', path.join(ROOT, 'private/agent_inbox/planner_texts')), day);
    const files = fs.existsSync(dd) ? fs.readdirSync(dd).filter(f => /\.txt$/i.test(f) && fs.statSync(path.join(dd, f)).isFile()) : [];
    if (!files.length) { console.log(`drop ${day}: no files`); process.exit(0); }
    if (running()) { console.error(SQLITE ? 'an n8n run is going: wait for it' : 'sqlite3 not found: not saved'); process.exit(3); }
    let st = state, store = readJ(pF, {}), saved = 0; const cl = closedOf(dir), done = path.join(dd, 'done'), res = [];
    for (const f of files.sort()) {
      const id = f.replace(/\.txt$/i, ''), q = (queue.rows || []).find(r => String(r.id) === id) || {};
      if (stoppedFor(st, 'planner')) { res.push(`${id}: not saved (planner reader stopped today: ${stoppedFor(st, 'planner')})`); continue; }
      if ((Number(st.read) || 0) >= C.daily_max) { res.push(`${id}: not saved (daily cap ${C.daily_max} reached)`); continue; }
      if (cl[id]) { res.push(`${id}: closed (${cl[id].why}): moved to done, not saved`); fs.mkdirSync(done, { recursive: true }); fs.renameSync(path.join(dd, f), path.join(done, f)); continue; }
      const d = parseDrop(fs.readFileSync(path.join(dd, f), 'utf8'));
      try {
        const r = saveText({ store, state: st, id, text: d.text, from: 'planner', link: d.link || q.linkedin || q.link || '', company: q.company || '', role: q.role || '' });
        store = r.store; st = r.state; saved++; res.push(`${id}: saved (${r.store['id:' + id].jd.length} characters)`);
        fs.mkdirSync(done, { recursive: true }); fs.renameSync(path.join(dd, f), path.join(done, f));
      } catch (e) { res.push(`${id}: not saved (${e.message})`); if (/sign-in or warning/.test(e.message)) st = stopState(st, `planner drop file ${id}: ${e.message}`, 'planner'); }
    }
    if (saved) writeJ(pF, store); saveState(dir, st);
    console.log(`drop ${day}: ${saved} of ${files.length} saved; today ${st.read} of ${C.daily_max}\n` + res.join('\n'));
  } else { console.error('commands: list, save, stop, fail, status, report, closed, drop'); process.exit(2); }
}
