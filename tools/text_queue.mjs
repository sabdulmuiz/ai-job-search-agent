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
// Every text read goes into pick_texts.json by Pipeline ID (from: browser or chrome); the next run's pick re-score checks a UK row
// from it, and private/uk_recheck.mjs (fix task) can check it the same day.
//   node tools/text_queue.mjs list [--reader chrome|browser] [--json]   what is left today (the daily cap and a stop applied)
//   node tools/text_queue.mjs save <id> <text file> --from chrome|browser [--link <url>]
//   node tools/text_queue.mjs stop "<why>" [--reader chrome|browser]    stop for the day (a warning, sign-in wall, bot check or 429)
//   node tools/text_queue.mjs fail <id> "<why>"                          the browser reader could not read it (a Glassdoor or Indeed page then goes to Chrome)
//   node tools/text_queue.mjs status
// --dir <files_dir> overrides the files folder (tests); the default is the configured workflow's sponsor_check.files_dir.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const QUEUE_DEFAULTS = { daily_max: 25, gap_s: [10, 20], chrome_hosts: ['glassdoor', 'indeed'] };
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
  return { dir, daily_max: num('daily_max', QUEUE_DEFAULTS.daily_max), gap_s: gap.length === 2 ? gap : QUEUE_DEFAULTS.gap_s,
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

// what is left to read today: queue rows with no text yet in pick_texts.json, for one reader, within the daily cap; none after a stop
export function leftToday({ queue, store, state, reader = '', dailyMax = QUEUE_DEFAULTS.daily_max, minChars = 300, hosts = QUEUE_DEFAULTS.chrome_hosts }) {
  if (stoppedFor(state, reader) || (state.stopped && !state.stopped_by)) return [];
  const room = Math.max(0, dailyMax - (Number(state.read) || 0));
  const has = id => String((store['id:' + id] || {}).jd || '').length >= minChars;
  const failedBrowser = q => reader === 'browser' && (state.failed || {})[String(q.id)];   // the browser reader does not try a failed page again today
  return (queue.rows || []).map(q => ({ ...q, reader: readerOf(q, state, hosts) }))
    .filter(q => !has(q.id) && (!reader || q.reader === reader) && !failedBrowser(q) && (reader || !stoppedFor(state, q.reader))).slice(0, room);
}
export const failState = (state, id, why) => ({ ...state, failed: { ...(state.failed || {}), [String(id)]: String(why || 'not read').slice(0, 160) } });

// the text saved for one row (pick_texts.json format), and the state after it
export function saveText({ store, state, id, text, from, link = '', day = todayPkt(), company = '', role = '' }) {
  const t = String(text || '').replace(/\r/g, '').trim();
  if (t.length < 300) throw new Error(`text too short (${t.length} characters): not saved`);
  if (STOP_WORDS.test(t.slice(0, 300)) && t.length < 1500) throw new Error('looks like a sign-in or warning page: not saved; stop for the day');
  const prev = store['id:' + id] || {};
  const next = { ...store, ['id:' + id]: { jd: t.slice(0, 20000), date: day, company: prev.company || company, role: prev.role || role, from, link } };
  const st = { ...state, read: (Number(state.read) || 0) + 1, by: { ...state.by, [from]: ((state.by || {})[from] || 0) + 1 }, log: [...(state.log || []), { id: String(id), from, at: new Date().toISOString() }] };
  return { store: next, state: st };
}

export const stopState = (state, why, reader = '') => reader
  ? { ...state, stops: { ...(state.stops || {}), [reader]: String(why || 'stopped') }, stopped_at: new Date().toISOString() }
  : { ...state, stopped: String(why || 'stopped'), stopped_by: '', stopped_at: new Date().toISOString() };

const running = () => { try { return Number(execFileSync('sqlite3', [path.join(process.env.HOME, '.n8n/database.sqlite'), "select count(*) from execution_entity where status in ('running','new','waiting')"]).toString().trim()); } catch { return 0; } };

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = process.argv.slice(2), cmd = a[0];
  const opt = (k, d) => { const i = a.indexOf(k); return i > 0 ? a[i + 1] : d; };
  const C = configOf(), dir = opt('--dir', C.dir);
  if (!dir) { console.error('no files_dir: run node private/configure_workflow.mjs first, or pass --dir'); process.exit(2); }
  const qF = path.join(dir, 'text_queue.json'), pF = path.join(dir, 'pick_texts.json');
  const queue = readJ(qF, { rows: [] }), state = stateOf(dir);
  if (cmd === 'list' || cmd === 'status') {
    const store = readJ(pF, {});
    const left = leftToday({ queue, store, state, reader: opt('--reader', ''), dailyMax: C.daily_max, hosts: C.chrome_hosts });
    const stops = { ...(state.stopped ? { all: state.stopped } : {}), ...(state.stops || {}) };
    if (a.includes('--json')) console.log(JSON.stringify({ date: state.date, read: state.read, daily_max: C.daily_max, gap_s: C.gap_s, stopped: state.stopped, stops, failed: state.failed, left }, null, 1));
    else {
      console.log(`queue ${queue.date || '-'}: ${(queue.rows || []).length} rows (${(queue.rows || []).filter(q => String(q.id).startsWith('src:')).length} job-board roles not in Pipeline yet); today ${state.read} of ${C.daily_max} read${Object.keys(stops).length ? `; STOPPED: ${Object.entries(stops).map(([k, v]) => `${k}: ${v}`).join('; ')}` : ''}`);
      for (const q of left) console.log(`${q.id}\t${q.reader}\t${q.market}\t${q.age_days ?? '?'}d\t${q.company} - ${q.role}\t${q.reader === 'chrome' ? (q.linkedin || q.link) : q.link}`);
    }
  } else if (cmd === 'save') {
    const id = a[1], file = a[2], from = opt('--from', '');
    if (!id || !file || !['chrome', 'browser'].includes(from)) { console.error('usage: save <id> <text file> --from chrome|browser'); process.exit(2); }
    if (running()) { console.error('an n8n run is going: wait for it (pick_texts.json is rewritten at its end)'); process.exit(3); }
    if (stoppedFor(state, from)) { console.error(`stopped for today: ${stoppedFor(state, from)}`); process.exit(4); }
    if ((Number(state.read) || 0) >= C.daily_max) { console.error(`daily cap reached (${C.daily_max})`); process.exit(4); }
    const store = readJ(pF, {}), q = (queue.rows || []).find(r => String(r.id) === String(id)) || {};
    try {
      const r = saveText({ store, state, id, text: fs.readFileSync(file, 'utf8'), from, link: opt('--link', q.linkedin || q.link || ''), company: q.company || '', role: q.role || '' });
      writeJ(pF, r.store); saveState(dir, r.state);
      console.log(`saved ${id} (${r.store['id:' + id].jd.length} characters, from ${from}); today ${r.state.read} of ${C.daily_max}`);
    } catch (e) { console.error(e.message); process.exit(5); }
  } else if (cmd === 'stop') {
    saveState(dir, stopState(state, a[1], opt('--reader', ''))); console.log(`stopped for today${opt('--reader', '') ? ' (' + opt('--reader', '') + ' reader)' : ''}: ${a[1]}`);
  } else if (cmd === 'fail') {
    if (!a[1]) { console.error('usage: fail <id> "<why>"'); process.exit(2); }
    saveState(dir, failState(state, a[1], a[2])); console.log(`not read by the browser reader: ${a[1]}`);
  } else { console.error('commands: list, save, stop, fail, status'); process.exit(2); }
}
