// Browser careers reader (Batch F, score-v29): opens careers sites that build their job list in the browser (a script app)
// with a headless Chromium (Playwright, free), reads the job links the page shows, and saves them to browser_jobs.json in
// the agent's files folder. The workflow's "browser" careers reader takes the postings from that file (written today only).
//
// - Honest User-Agent (Config careers_sites.user_agent), one site at a time, a pause between pages, no logins, no cookies
//   kept between runs, cookie banners left alone.
// - A challenge page, a CAPTCHA, a sign-in page or an error status stops that site at once: it is marked "blocked" and
//   the reader moves on. Nothing is retried or worked around.
// - For roles whose title fits a track, up to --details job pages per site are opened for the date and the job text.
// - The requests a page makes are checked against the known job systems: a site that turns out to run Workday, Taleo,
//   Greenhouse and so on is reported (ats_seen), so it can be read by that system's reader instead.
//
// Usage: node tools/browser_reader.mjs --dir <files folder> [--sites <file>] [--out <file>] [--only <text>] [--details N]
//   The sites file (browser_sites.json in the folder, written by each live run) is [{ board, url, companies }].
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const dir = flag('--dir', process.env.AGENT_FILES_DIR || '');
const sitesFile = flag('--sites', dir ? path.join(dir, 'browser_sites.json') : '');
// --queue-only reads only the posting-text queue (no sites, no official data), after the morning
// run has written today's text_queue.json (the 07:31 pass only ever saw yesterday's). It waits while an n8n run is going (the run
// rewrites pick_texts.json at its end), reads nothing when the queue is not today's, and writes browser_queue.json, never browser_jobs.json.
const QUEUE_ONLY = args.includes('--queue-only');
const outFile = flag('--out', dir ? path.join(dir, QUEUE_ONLY ? 'browser_queue.json' : 'browser_jobs.json') : '');
const only = (flag('--only', '') || '').toLowerCase();
const maxDetails = Number(flag('--details', 4));
if (!sitesFile || !outFile) { console.error('usage: node tools/browser_reader.mjs --dir <files folder> [--sites f] [--out f]'); process.exit(2); }
// the daily official-data fetch (tools/uk_official_data.py --if-due) runs first, before the
// 07:43 run, also while the agent is Paused (it fetches public data only); a failure is logged and never stops the reader.
if (!args.includes('--no-official') && !QUEUE_ONLY && dir) {
  const py = new URL('./uk_official_data.py', import.meta.url).pathname;
  const r = (await import('node:child_process')).spawnSync('python3', [py, '--if-due', '--dir', dir], { encoding: 'utf8', timeout: 300000, env: { ...process.env, PATH: `/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:${process.env.PATH || ''}` } });
  console.log(`${new Date().toISOString()} ${((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(0, 8).join(' | ') || 'official data: no output'}`);
}
// while the agent is Paused (control box), the reader reads nothing and writes nothing. The check is the owner's
// private/agent_paused.mjs when it exists (exit 10 = paused); --ignore-pause or no such file skips it.
{ const chk = new URL('../private/agent_paused.mjs', import.meta.url).pathname;
  if (!args.includes('--ignore-pause') && fs.existsSync(chk)) {
    const r = (await import('node:child_process')).spawnSync(process.execPath, [chk], { encoding: 'utf8', timeout: 200000 });
    if (r.status === 10) { console.log(`${new Date().toISOString()} agent paused: nothing to do`); process.exit(0); }
  } }

// the agent's own Config and rules (titles, markets), loaded as the careers tool does
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => new Date().toISOString().slice(0, 10), toMillis: () => Date.now(), toISO: () => new Date().toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'test' }, $now, () => one({}), Date)[0].json;
const H = new Function('$', read('_helpers.js') + '\nreturn { titleTrack, excludedTitle, marketInfo, careersPlatform, lc };')(n => one(n === 'Config' ? C : {}));
const tracks = Object.keys(C.tracks || {});
const BX = C.browser_reader || {};
const UA = (C.careers_sites || {}).user_agent || 'Mozilla/5.0 (compatible; job-search-agent/1.0)';
const PAUSE = Number(process.env.BROWSER_READER_PAUSE_MS || (BX.pause_ms ?? 2500)), SITE_S = BX.site_timeout_s ?? 60, TOTAL_S = BX.total_time_s ?? 600;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const jitter = () => sleep(PAUSE + Math.floor(Math.random() * PAUSE));

// on battery after a dark wake the Mac is half asleep (no network, timers paused). Do not start: check every
// 3 minutes until a full wake or the charger is connected; give up at 12:00 with a log line. pmset is only read, never changed.
// asleep = on battery without a full wake right now (IOPMrootDomain's System Capabilities has no graphics bit), or,
// when that cannot be read, the pmset log's last wake was a dark wake or none is logged. On 10 Dec the reader read one site and
// timed out on two (4,441 s each) with dark_wake false. With no full wake by 12:00 every site is "skipped: asleep on battery"
// and nothing is read; the same check runs before each site, so the list is never read in half.
const giveUp = Number(process.env.BROWSER_READER_GIVE_UP || 1200);
const POLL_MS = Number(process.env.BROWSER_READER_WAKE_POLL_MS || 180000);
const noWait = args.includes('--no-wake-wait');
const hhmmNow = () => { const d = new Date(); return d.getHours() * 100 + d.getMinutes(); };
// waits for a full wake; false when 12:00 (giveUp) comes first
async function awake(where) {
  if (noWait) return true;
  let w = powerState();
  while (w.asleep) {
    const d = new Date();
    if (hhmmNow() >= giveUp) { console.log(`${d.toISOString()} not read: Mac never fully woke ${where} (on battery without a full wake until ${String(giveUp).padStart(4, '0').replace(/(..)$/, ':$1')})`); return false; }
    console.log(`${d.toISOString()} waiting ${where}: on battery without a full wake (${w.why}); checking again in ${Math.round(POLL_MS / 1000)} s`);
    await sleep(POLL_MS);
    w = powerState();
  }
  return true;
}
let sites = [];
try { sites = JSON.parse(fs.readFileSync(sitesFile, 'utf8')); } catch (e) { console.error(`no sites file (${sitesFile}): ${e.message}`); }
if (QUEUE_ONLY) sites = [];
if (only) sites = sites.filter(s => `${s.board} ${(s.companies || []).join(' ')}`.toLowerCase().includes(only));

const CHALLENGE = /just a moment|attention required|access denied|are you a robot|security check|verify you are human|captcha|pardon our interruption|request unsuccessful|bot detection/i;
const SIGNIN = /\b(sign[ -]?in|log[ -]?in|sign[ -]?up)\b/i;
const blockedWhy = async (page, resp) => {
  const st = resp ? resp.status() : 0;
  if ([401, 403, 407, 429].includes(st)) return `HTTP ${st}`;
  const title = await page.title().catch(() => '');
  if (CHALLENGE.test(title)) return `challenge page ("${title.slice(0, 60)}")`;
  if (SIGNIN.test(title) && title.length < 80) return `sign-in page ("${title.slice(0, 60)}")`;
  if (/\/(login|signin|sign-in|sso|auth)\b/i.test(new URL(page.url()).pathname)) return `sent to a sign-in page (${new URL(page.url()).pathname})`;
  const frames = page.frames().map(f => f.url()).join(' ');
  if (/challenges\.cloudflare\.com|recaptcha\/api2\/(?:anchor|bframe)|hcaptcha\.com\/captcha|captcha-delivery|perimeterx|px-captcha|geo\.captcha/i.test(frames)) return 'CAPTCHA or bot check';
  const body = await page.evaluate(() => (document.body ? document.body.innerText : '').slice(0, 3000)).catch(() => '');
  if (/verify you are (a )?human|checking your browser|press (and|&) hold|enable javascript and cookies to continue|unusual traffic/i.test(body)) return 'bot check in the page';
  if (st >= 400) return `HTTP ${st}`;
  return '';
};

// job links on the page: an <a> whose link looks like a job and whose text looks like a title; its card gives the place
const extract = page => page.evaluate(() => {
  const JOBISH = /(\/|=|-|_)(job|jobs|vacanc(y|ies)|position|opening|requisition|req|jobdetail|job-detail|posting|jobid|job_id)s?([\/=?#_-]|\d|$)|[_\/-]r\d{5,}\b|[?&](jobid|job_id|id|jid|req)=\w{3,}/i;
  const here = location.href.split('#')[0];
  const STOP = /^(search|view|see|show|load|browse|explore|find|apply|learn|read|back|next|previous|more|all|filter|sign|log|join|careers?|jobs?|home|students?|graduates?|experienced|benefits|our|about|contact|privacy|cookie|terms|skip)\b/i;
  const out = [], seen = new Set();
  const GENERIC = /^(view|see|read|more|apply|full job description|job description|details|view (job|position|role|details|vacancy)|learn more|find out more|read more|apply now|view position)\b/i;
  const card = a => a.closest('li, article, tr, [class*="card" i], [class*="job" i], [class*="result" i], [class*="item" i], [class*="vacanc" i], [role="listitem"]');
  const byUrl = new Map();
  for (const a of document.querySelectorAll('a[href]')) {
    const href = a.href.split('#')[0]; if (!/^https?:/i.test(href) || href === here || /\?(?:[^=]*filter|.*serviceLine=)|[?&](locale|lang|language|hl)=/i.test(href) || !JOBISH.test(href)) continue;
    const rawText = (a.innerText || a.getAttribute('aria-label') || '').trim();
    const head = a.querySelector('h1, h2, h3, h4, h5, [class*="title" i]');
    let text = ((head && head.innerText) || rawText.split(/\n/).map(x => x.trim()).find(x => x.length >= 5) || rawText).replace(/\s+/g, ' ').trim();
    const c = card(a);
    if (!text || GENERIC.test(text)) { const h = c && c.querySelector('h1, h2, h3, h4, h5, [class*="title" i]'); text = h ? (h.innerText || '').replace(/\s+/g, ' ').trim() : ''; }
    if (text.length < 5 || text.length > 140 || STOP.test(text) || text.split(' ').length < 2) continue;
    let ctx = (c && c !== a ? c.innerText || '' : rawText).replace(/\s+/g, ' ').trim();
    if (ctx.length > 400) ctx = '';
    if (!byUrl.has(href)) byUrl.set(href, { title: text.slice(0, 140), url: href, context: ctx.replace(text, '').trim().slice(0, 200) });
  }
  out.push(...byUrl.values());
  return out;
});

// arrays of job-like objects in the JSON the page fetched: a title key, and an id or link; the biggest list wins
const TK = ['title', 'jobTitle', 'JobTitle', 'job_title', 'postingTitle', 'positionTitle', 'Title', 'name', 'PositionTitle', 'requisitionTitle'];
const UK = ['url', 'jobUrl', 'JobUrl', 'applyUrl', 'absolute_url', 'link', 'href', 'externalUrl', 'detailsUrl', 'canonicalUrl', 'externalPath', 'jobPath'];
const IK = ['id', 'jobId', 'JobId', 'job_id', 'requisitionId', 'reqId', 'ReqId', 'requisitionNumber', 'slug', 'code'];
const LK = ['location', 'locations', 'Location', 'city', 'City', 'country', 'Country', 'office', 'offices', 'Offices', 'JobLocation', 'jobLocation', 'locationName', 'primaryLocation', 'Region'];
const DK = ['datePosted', 'postedDate', 'PostedDate', 'posted_on', 'postedOn', 'publishedDate', 'published_at', 'publishDate', 'createdAt', 'created_at', 'postingDate', 'PostingDate', 'startDate', 'date'];
const strOf = v => v == null ? '' : typeof v === 'string' || typeof v === 'number' ? String(v) : Array.isArray(v) ? v.map(strOf).filter(Boolean).join('; ')
  : typeof v === 'object' ? strOf(v.name || v.Name || v.city || v.label || v.title || v.LocationName || [v.city, v.country].filter(Boolean).join(', ')) : '';
const jobsFromData = (datas, anchors) => {
  let best = [];
  const walk = (x, depth) => {
    if (!x || depth > 6) return;
    if (Array.isArray(x)) {
      const objs = x.filter(o => o && typeof o === 'object' && !Array.isArray(o));
      const tk = TK.find(k => objs.length && objs.filter(o => typeof o[k] === 'string' && o[k].length >= 3 && o[k].length <= 140).length >= objs.length * 0.8);
      const ik = tk && [...IK, ...UK].find(k => objs.filter(o => o[k] != null && o[k] !== '').length >= objs.length * 0.8);
      if (tk && ik && objs.length > best.length && !(tk === 'name' && !objs.some(o => LK.some(k => o[k]) || DK.some(k => o[k])))) best = objs.map(o => ({ o, tk }));
      for (const o of x.slice(0, 200)) walk(o, depth + 1);
      return;
    }
    if (typeof x === 'object') for (const v of Object.values(x)) walk(v, depth + 1);
  };
  for (const d of datas) walk(d.json, 0);
  return best.map(({ o, tk }) => {
    const id = strOf(IK.map(k => o[k]).find(v => v != null && v !== ''));
    let url = strOf(UK.map(k => o[k]).find(v => typeof v === 'string' && v));
    const a = anchors.find(a => (id && a.url.includes(id)) || a.title.startsWith(o[tk]));
    if (a && (!url || !/^https?:/.test(url))) url = a.url;
    const dv = DK.map(k => o[k]).find(v => v); const t = dv ? Date.parse(typeof dv === 'number' && dv < 1e11 ? dv * 1000 : dv) : NaN;
    return { id: id || url, title: o[tk].trim(), url: /^https?:/.test(url) ? url : '', context: strOf(LK.map(k => o[k]).find(v => v)).slice(0, 200), posted_ms: Number.isFinite(t) ? t : null };
  }).filter(p => p.url);
};

// a job page: schema.org JobPosting first (title, date, place, text), else the page's main text
const jobPage = async (page, p) => {
  const ld = await page.evaluate(() => {
    const all = [];
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) { try { const j = JSON.parse(s.textContent); all.push(...(Array.isArray(j) ? j : j['@graph'] || [j])); } catch (e) {} }
    return all.find(x => x && (x['@type'] === 'JobPosting' || (Array.isArray(x['@type']) && x['@type'].includes('JobPosting')))) || null;
  }).catch(() => null);
  if (ld) {
    if (ld.datePosted) { const t = Date.parse(ld.datePosted); if (Number.isFinite(t)) { p.posted_ms = t; p.date_source = 'browser: schema.org datePosted'; } }
    const locs = [].concat(ld.jobLocation || []).map(l => { const a = (l && l.address) || {}; return [a.addressLocality, a.addressRegion, a.addressCountry && (a.addressCountry.name || a.addressCountry)].filter(Boolean).join(', '); }).filter(Boolean);
    if (locs.length) p.location = locs.join('; ');
    if (ld.description) p.description = String(ld.description).replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 6000);
  }
  if (!p.description || p.description.length < 200) {
    const txt = await page.evaluate(() => { const m = document.querySelector('main, [role="main"], article, #content, .content') || document.body; return (m ? m.innerText : '').replace(/\s+/g, ' ').trim(); }).catch(() => '');
    if (txt.length > (p.description || '').length) p.description = txt.slice(0, 6000);
  }
};

const t0 = Date.now(), result = { written_at: new Date().toISOString(), date: new Date().toISOString().slice(0, 10), user_agent: UA, sites: [] };
const save = () => {
  result.seconds = Math.round((Date.now() - t0) / 1000);
  fs.writeFileSync(outFile + '.tmp', JSON.stringify(result));
  fs.renameSync(outFile + '.tmp', outFile);
  console.log(`${result.sites.length} sites in ${result.seconds} s -> ${outFile}`);
};
// no full wake by 12:00: every site is skipped, nothing is read (never half the list)
const skipAll = async br => {
  if (br) await br.close().catch(() => {});
  result.sites = sites.map(s => ({ board: s.board, url: s.url, companies: s.companies || [], status: 'skipped', note: 'skipped: asleep on battery', postings: [], ats_seen: [], ms: 0, pages: 0 }));
  result.skipped = 'asleep on battery';
  result.power = powerState(true);
  save();
  process.exit(0);
};
if (!(await awake('before the first site'))) await skipAll(null);
const browser = sites.length ? await chromium.launch({ headless: true }) : null;
for (const s of sites) {
  if (!(await awake('before ' + s.board))) await skipAll(browser);
  const st = { board: s.board, url: s.url, companies: s.companies || [], status: 'ok', note: '', postings: [], ats_seen: [], ms: 0, pages: 0 };
  const t1 = Date.now();
  if ((Date.now() - t0) / 1000 > TOTAL_S) { st.status = 'late'; st.note = `not read: the reader's ${TOTAL_S} s were used up`; result.sites.push(st); continue; }
  const ctx = await browser.newContext({ userAgent: UA, locale: 'en-GB', viewport: { width: 1280, height: 900 }, javaScriptEnabled: true });
  ctx.setDefaultTimeout(SITE_S * 1000);
  const page = await ctx.newPage();
  const asked = new Set(), datas = [];
  page.on('request', r => { const u = r.url(); if (/^https?:/.test(u)) asked.add(u.split('#')[0].slice(0, 300)); });
  // the page's own job data: JSON the page fetched (read as the page received it; never requested separately)
  page.on('response', async r => { try { if (!/json/i.test(r.headers()['content-type'] || '') || datas.length > 30) return; const t = await r.text(); if (t.length < 200 || t.length > 3e6) return; datas.push({ url: r.url(), json: JSON.parse(t) }); } catch (e) {} });
  try {
    const resp = await page.goto(s.url, { waitUntil: 'domcontentloaded', timeout: SITE_S * 1000 }); st.pages++;
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    let why = await blockedWhy(page, resp);
    if (why) throw Object.assign(new Error(why), { blocked: true });
    // let the list build: wait for job-like links, scroll a little (lazy lists), never click banners or buttons
    for (let i = 0; i < 4; i++) { const n = (await extract(page)).length; if (n >= 5) break; await page.mouse.wheel(0, 1500); await sleep(1500); }
    for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 2500); await sleep(800); }
    why = await blockedWhy(page, null);
    if (why) throw Object.assign(new Error(why), { blocked: true });
    const host = new URL(s.url).hostname.replace(/^www\./, '');
    const anchors = await extract(page);
    for (const a of await page.evaluate(() => [...document.querySelectorAll('a[href], iframe[src]')].map(x => x.href || x.src)).catch(() => [])) asked.add(String(a).split('#')[0].slice(0, 300));
    const fromData = jobsFromData(datas, anchors);
    st.postings = (fromData.length >= anchors.length / 2 && fromData.length ? fromData : anchors).map(p => ({ id: p.id || p.url.replace(/^https?:\/\//, '').replace(/#.*$/, '').replace(/\/$/, ''), title: p.title, url: p.url, location: p.context,
      remote: /\bremote\b/i.test(p.context), posted_ms: p.posted_ms || null, date_source: p.posted_ms ? 'browser: page data' : 'none', description: '' }));
    st.from = fromData.length && st.postings.length === fromData.length ? 'page data' : 'links';
    // "Posted 3 days ago" on the card: that day (the list's own words)
    for (const p of st.postings) if (!p.posted_ms) { const m = p.location.match(/\bposted\s+(today|yesterday|(\d+)\+?\s+days?\s+ago)/i);
      if (m) { const d = /today/i.test(m[1]) ? 0 : /yesterday/i.test(m[1]) ? 1 : Number(m[2]); p.posted_ms = Date.parse(new Date(Date.now() - d * 864e5).toISOString().slice(0, 10) + 'T00:00:00Z'); p.date_source = 'browser: "posted N days ago" on the list'; } }
    // the systems behind the page (its own requests)
    const seenAts = new Map();
    for (const u of asked) { const d = H.careersPlatform(u, ''); if (d && d.board && !/^own site/.test(d.platform) && d.platform !== 'cornerstone') seenAts.set(`${d.platform}|${d.board}`, (seenAts.get(`${d.platform}|${d.board}`) || 0) + 1); }
    st.ats_seen = [...seenAts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => ({ platform: k.split('|')[0], board: k.split('|').slice(1).join('|'), requests: n }));
    // job pages for roles that fit a track (not excluded, not Other)
    const fits = st.postings.filter(p => H.titleTrack(p.title, tracks, '') && !H.excludedTitle(H.lc(p.title)) && H.marketInfo(p.location, p.remote).market !== 'Other').slice(0, maxDetails);
    for (const p of fits) {
      if ((Date.now() - t1) / 1000 > SITE_S * 2) break;
      await jitter();
      const r2 = await page.goto(p.url, { waitUntil: 'domcontentloaded', timeout: SITE_S * 1000 }).catch(() => null); st.pages++;
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      const w2 = await blockedWhy(page, r2);
      if (w2) throw Object.assign(new Error(`job page: ${w2}`), { blocked: true });
      await jobPage(page, p); p.detail_read = true;
    }
    st.note = `${st.postings.length} job links, ${fits.length} job pages read` + (host ? '' : '');
    if (!st.postings.length) { st.status = 'empty'; st.note = 'no job links found on the page'; }
  } catch (e) {
    st.status = e.blocked ? 'blocked' : 'failed'; st.note = String(e.message || e).split('\n')[0].slice(0, 160); st.postings = [];
  }
  st.ms = Date.now() - t1;
  await ctx.close().catch(() => {});
  result.sites.push(st);
  console.log(`${st.status.padEnd(7)} ${String(Math.round(st.ms / 1000)).padStart(3)} s  ${s.board}  ${st.note}${st.ats_seen.length ? '  [runs on ' + st.ats_seen.map(a => `${a.platform} ${a.board}`).join(', ') + ']' : ''}`);
  await jitter();
}
// the posting-text queue's pages other than LinkedIn (text_queue.json from the run), logged out, one at a
// time, gap_s apart, within the day's cap (tools/text_queue.mjs); the first block, sign-in page or 429 stops the queue for the day.
// LinkedIn entries are left for the 09:00 review (the user's signed-in Chrome; 10:11 fix task as fallback). Texts go into pick_texts.json by Pipeline ID.
// a block on a job board in chrome_hosts (Glassdoor, Indeed) does not stop the queue: that page and the rest of that
// host's pages are marked failed for today (never retried here) and go to the signed-in Chrome read; a block anywhere else stops this reader.
let qBrowser = browser;
let queueReady = true;
if (QUEUE_ONLY && dir) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  const TQ0 = await import('./text_queue.mjs');
  const busy = () => { if (!TQ0.SQLITE) return true; try { return Number(execFileSync(TQ0.SQLITE, [path.join(process.env.HOME, '.n8n/database.sqlite'), "select count(*) from execution_entity where status in ('running','new','waiting')"]).toString().trim()) > 0; } catch { return true; } };
  for (let i = 0; i < 15 && busy(); i++) { console.log(`${new Date().toISOString()} queue-only: an n8n run is going, waiting 3 min`); await sleep(180000); }
  const qd = (() => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'text_queue.json'), 'utf8')).date || ''; } catch { return ''; } })();
  if (busy()) { queueReady = false; result.text_queue = { skipped: 'an n8n run was still going after 45 minutes' }; }
  else if (qd !== today) { queueReady = false; result.text_queue = { skipped: `text_queue.json is from ${qd || 'no date'}, not today: the run has not written today's queue` }; }
  if (!queueReady) console.log(`${new Date().toISOString()} queue-only: ${result.text_queue.skipped}`);
}
if (queueReady && !args.includes('--no-queue') && dir && fs.existsSync(path.join(dir, 'text_queue.json'))) {
  const TQ = await import('./text_queue.mjs');
  const qcfg = { daily_max: Number(((C.daily_picks || {}).text_queue || {}).daily_max || 25), gap: ((C.daily_picks || {}).text_queue || {}).gap_s || [10, 20],
    hosts: ((C.daily_picks || {}).text_queue || {}).chrome_hosts || TQ.QUEUE_DEFAULTS.chrome_hosts };
  const boardHost = u => { const h = String(u || '').replace(/^https?:\/\//i, '').split('/')[0]; return qcfg.hosts.find(x => new RegExp('(^|\\.)' + x + '\\.', 'i').test(h)) || ''; };
  const hostBlocked = {};
  const pF = path.join(dir, 'pick_texts.json'), sF = path.join(dir, 'text_queue_state.json');
  const queue = JSON.parse(fs.readFileSync(path.join(dir, 'text_queue.json'), 'utf8'));
  let store = JSON.parse(fs.existsSync(pF) ? fs.readFileSync(pF, 'utf8') : '{}'), state = TQ.stateOf(dir);
  const left = TQ.leftToday({ queue, store, state, reader: 'browser', dailyMax: qcfg.daily_max, hosts: qcfg.hosts, closed: TQ.closedOf(dir) });
  result.text_queue = { asked: left.length, saved: 0, failed: [], stopped: TQ.stoppedFor(state, 'browser') || '', to_chrome: 0 };
  if (left.length && !qBrowser) qBrowser = await chromium.launch({ headless: true });
  for (const [k, q] of left.entries()) {
    if (!(await awake('before queue ' + q.id))) break;
    if (hostBlocked[boardHost(q.link)]) { state = TQ.failState(state, q.id, `${boardHost(q.link)} blocked the logged-out reader today`); result.text_queue.to_chrome++; continue; }
    if (k) await sleep(1000 * (qcfg.gap[0] + Math.random() * (qcfg.gap[1] - qcfg.gap[0])));
    const ctx = await qBrowser.newContext({ userAgent: UA, locale: 'en-GB', viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    try {
      const resp = await page.goto(q.link, { waitUntil: 'domcontentloaded', timeout: SITE_S * 1000 });
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      const why = await blockedWhy(page, resp);
      if (why && boardHost(q.link)) { hostBlocked[boardHost(q.link)] = why; state = TQ.failState(state, q.id, `${why} (logged out)`); result.text_queue.to_chrome++; result.text_queue.failed.push({ id: q.id, why });
        console.log(`queue   ${q.id} ${q.company}: ${why}: left to the signed-in Chrome read`); await ctx.close(); continue; }
      if (why) { state = TQ.stopState(state, `browser reader: ${why} at ${new URL(q.link).hostname}`, 'browser'); result.text_queue.stopped = TQ.stoppedFor(state, 'browser'); await ctx.close(); break; }
      const text = await page.evaluate(() => {
        for (const s of document.querySelectorAll('script[type="application/ld+json"]')) { try { const j = JSON.parse(s.textContent); const a = [].concat(j['@graph'] || j); const jp = a.find(x => x && /JobPosting/.test(x['@type'])); if (jp && jp.description) { const d = document.createElement('div'); d.innerHTML = jp.description; return d.innerText; } } catch (e) {} }
        return (document.querySelector('main') || document.body || {}).innerText || '';
      }).catch(() => '');
      const r = TQ.saveText({ store, state, id: q.id, text, from: 'browser', link: q.link, company: q.company, role: q.role });
      store = r.store; state = r.state; result.text_queue.saved++;
      console.log(`queue   ${q.id} ${q.company}: saved ${store['id:' + q.id].jd.length} characters`);
    } catch (e) { if (/sign-in or warning/.test(String(e.message)) && !boardHost(q.link)) { state = TQ.stopState(state, `browser reader: sign-in or warning page at ${q.link}`, 'browser'); result.text_queue.stopped = TQ.stoppedFor(state, 'browser'); }
      else if (/sign-in or warning/.test(String(e.message))) hostBlocked[boardHost(q.link)] = 'sign-in or warning page';
      state = TQ.failState(state, q.id, String(e.message || e).split('\n')[0]); if (boardHost(q.link)) result.text_queue.to_chrome++;
      result.text_queue.failed.push({ id: q.id, why: String(e.message || e).split('\n')[0].slice(0, 120) }); console.log(`queue   ${q.id} ${q.company}: ${String(e.message || e).split('\n')[0].slice(0, 120)}`); }
    await ctx.close().catch(() => {});
    if (TQ.stoppedFor(state, 'browser')) break;
  }
  if (result.text_queue.saved) { fs.writeFileSync(pF + '.tmp', JSON.stringify(store)); fs.renameSync(pF + '.tmp', pF); }
  fs.writeFileSync(sF + '.tmp', JSON.stringify(state)); fs.renameSync(sF + '.tmp', sF);
}
if (qBrowser) await qBrowser.close();
// power state at the start of the morning (pmset), so a slow morning on battery or after a dark wake shows in the daily review
result.power = powerState(true);
console.log(`power: ${result.power.source}${result.power.dark_wake ? ', last wake was a dark wake' : ''} (${result.power.last_wake || 'no wake logged'})`);
save();

function powerState(record = false) {
  // tests: BROWSER_READER_FAKE_POWER is a JSON file holding a list of states, one used per check (the last one repeats)
  const fake = process.env.BROWSER_READER_FAKE_POWER;
  if (fake) {
    const list = JSON.parse(fs.readFileSync(fake, 'utf8')); const w = list.length > 1 ? list.shift() : list[0];
    fs.writeFileSync(fake, JSON.stringify(list));
    return { ...w, asleep: w.source === 'on battery' && (w.full_wake === false || (w.full_wake == null && (w.dark_wake || !w.last_wake))), why: w.full_wake === false ? 'no graphics: a dark wake' : 'fake' };
  }
  const run = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', timeout: 15000, maxBuffer: 64 << 20 }); } catch (e) { return ''; } };
  const batt = run('/usr/bin/pmset', ['-g', 'batt']);
  const source = /Battery Power/.test(batt) ? 'on battery' : /AC Power/.test(batt) ? 'on mains power' : 'power unknown';
  const capM = run('/usr/sbin/ioreg', ['-n', 'IOPMrootDomain', '-r', '-d', '1']).match(/"System Capabilities" = (\d+)/);
  const caps = capM ? Number(capM[1]) : null, full_wake = caps == null ? null : (caps & 2) !== 0;
  // the pmset log only when ioreg gives nothing, or for the morning's record (it is large: about 7 s)
  const wakes = (caps == null || record ? run('/usr/bin/pmset', ['-g', 'log']) : '').split('\n').filter(l => /\s(DarkWake|Wake)\s+(DarkWake from|Wake from)/.test(l));
  const last = (wakes[wakes.length - 1] || '').replace(/\s+/g, ' ').trim();
  const dark_wake = /\bDarkWake\b/.test(last.split(' ').slice(3, 4).join(' '));
  const asleep = source === 'on battery' && (full_wake === false || (full_wake == null && (dark_wake || !last)));   // a missing log line counts only when ioreg gave nothing
  return { source, battery: (batt.match(/(\d+)%/) || [])[1] ? Number(batt.match(/(\d+)%/)[1]) : null, capabilities: caps, full_wake, dark_wake, asleep,
    why: full_wake === false ? `System Capabilities ${caps}: no graphics, a dark wake` : full_wake ? 'full wake' : !last ? 'no wake logged' : 'last wake was a dark wake', last_wake: last.slice(0, 140) };
}
