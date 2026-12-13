// No role is judged without its text (fix request 12 Dec 2026, 1b), the UK client-placement hold (2), discovery's UK titles (3)
// and the core lane's tie-break (6). Runs outside n8n on the Code-node sources and the built workflow. Fictional rows only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { recheckDecision } from '../tools/uk_recheck_lib.mjs';
import { leftToday, saveText, stopState, failState, stoppedFor, STOP_WORDS, READERS, SQLITE, closeEntry, parseDrop } from '../tools/text_queue.mjs';
import { execFileSync } from 'node:child_process';
import { packGate } from '../tools/pack_gate.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const R = f => fs.readFileSync(path.join(root, 'src/nodes', f), 'utf8');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const NOW = Date.parse('2026-12-12T02:43:00Z');
const $now = { toFormat: () => '2026-12-12', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', R('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.today = '2026-12-12';
C.uk_job_code = { ...C.uk_job_code, enabled: true, new_entrant: true };
const uksoc = R('_uksoc.js').split('\n').filter(l => l.startsWith('const UKSOC')).join('\n');
const NAMES = ['ukGate', 'ukPickWhy', 'ukArrange', 'ukPendingCols', 'ukTextPending', 'textQueueEntry', 'ukPlacement', 'ukTitleClass', 'UK_TEXT_PENDING', 'UK_PENDING_NOTE',
  'UK_PLACEMENT_HOLD', 'xlDate', 'excludedTitle', 'titleTrack', 'ukHardHold', 'ukNotesLine', 'ukColumns', 'ukCodeWithdrawn', 'ukAnswer', 'ukLaneOf', 'ukMarket', 'ukCodeTitle', 'ukCode', 'ukMinPay', 'ukBasePay', 'ukPayCheck', 'ukTslCode'];
const H = new Function('CFG', uksoc + '\n' + R('_helpers.js').split('\n').filter(l => !/^\/\/@/.test(l) && !/^const CFG\b/.test(l)).join('\n') + `\nreturn { ${NAMES.join(', ')} };`)(C);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

// ---- 1b: a LinkedIn-only UK role with no text ----
const today = H.xlDate('2026-12-12');
const liRow = { id: '901', company: 'Fictional Ledger Ltd', role: 'Business Analyst', market: 'UK', fit: 88, added: today - 3,
  job_link: 'https://www.linkedin.com/jobs/view/4000000001/', apply_link: '', linkedin_link: 'https://www.linkedin.com/jobs/view/4000000001/' };
const q = H.textQueueEntry(liRow, today);
ok(q.reader === 'chrome' && q.linkedin && !q.link && q.uk && q.age_days === 3, 'queue: a LinkedIn-only UK row with no text is queued for the signed-in Chrome reader, with its age');
ok(H.textQueueEntry({ ...liRow, job_link: 'https://jobs.example-board.test/fictional/123' }, today).reader === 'browser', 'queue: a row with a company link goes to the logged-out browser reader');
const cols = H.ukPendingCols();
ok(cols['UK Skill Level'] === '' && H.ukTextPending(cols['UK Code Check']) && H.UK_PENDING_NOTE === 'UK job code: not checked yet (posting text pending)',
  'label: "UK job code: not checked yet (posting text pending)", no skill level');
ok(H.ukPickWhy({ uk_level: '', uk_check: cols['UK Code Check'] }) !== '', 'picks: a pending row is never a pick');
const d0 = recheckDecision(H, { title: 'Business Analyst', company: 'Fictional Ledger Ltd', text: '', hasText: false });
ok(d0.action === 'unchecked' && d0.uk.text_pending && /posting text pending/.test(d0.reason), 're-check: no text = pending, never withdrawn on its title');
ok(recheckDecision(H, { title: 'Sales Development Representative', text: '', hasText: false }).action === 'withdraw', 're-check: a hard_hold title is still held without text');

// ---- 1b: once the text arrives, the next run checks it (Pick Rescore Rows, built node) ----
const wf = JSON.parse(fs.readFileSync(path.join(root, 'workflow/job_search_agent.json'), 'utf8'));
const code = wf.nodes.find(n => n.name === 'Pick Rescore Rows').parameters.jsCode;
const TEXT = 'Fictional Ledger is hiring a Business Analyst to gather requirements from finance and operations teams, map current processes, ' +
  'write user stories and acceptance criteria, run workshops with stakeholders, analyse data in SQL and Excel, and recommend changes to systems and ways of working. '.repeat(3);
const pipeRow = (id, extra = {}) => ({ ID: id, Company: 'Fictional Ledger Ltd', Role: 'Business Analyst', Track: 'BA', Market: 'UK', Tier: 'A', 'Fit Score': 88, Status: 'Shortlisted',
  'Job Link': 'https://www.linkedin.com/jobs/view/4000000001/', 'Date Added': '2026-12-09', 'Posted Date': '2026-12-09', Notes: '', 'UK Skill Level': '', 'UK Code Check': H.UK_TEXT_PENDING, ...extra });
const runNode = (ptk, rows) => {
  const $ = name => {
    if (name === 'Config') return one(C);
    if (name === 'Pick Texts Known') return one(ptk);
    if (name === 'Read Pipeline') return { all: () => rows.map(json => ({ json })), first: () => ({ json: rows[0] }) };
    throw new Error('no node ' + name);
  };
  const fn = new (Object.getPrototypeOf(async function () {}).constructor)('$', '$input', '$execution', '$now', code);
  return fn.call({ helpers: { httpRequest: async () => { throw new Error('no fetch in this test'); } } }, $, one({}), { mode: 'production' }, $now);
};
const ptk = { ok: true, lens: {}, fails: {}, queued: { 902: TEXT } };
const outQ = await runNode(ptk, [pipeRow('902')]);
const r902 = outQ.find(o => o.json.pick_rescore && o.json.pick_rescore.id === '902');
ok(r902 && r902.json.rescore === true && /gather requirements/.test(r902.json.postings[0].description), 'next run: a queued text is scored again (no page fetch), so the UK check runs with it');
const outN = await runNode({ ok: true, lens: {}, fails: {}, queued: {} }, [pipeRow('903')]);
ok(!outN.some(o => o.json.rescore), 'next run: a row whose text has not come is left pending');

// ---- 1b: the queue's daily cap and the stop on a warning ----
const queue = { rows: Array.from({ length: 30 }, (_, i) => ({ id: String(1000 + i), reader: 'chrome' })) };
ok(leftToday({ queue, store: {}, state: { read: 0 }, dailyMax: 25 }).length === 25, 'cap: at most 25 pages a day');
ok(leftToday({ queue, store: {}, state: { read: 20 }, dailyMax: 25 }).length === 5, 'cap: pages already read today count');
ok(leftToday({ queue, store: {}, state: stopState({ read: 2 }, 'LinkedIn security check', 'chrome'), dailyMax: 25 }).length === 0, 'stop: after a warning nothing more is read that day');
let threw = '';
try { saveText({ store: {}, state: { read: 0 }, id: '1000', text: 'Sign in to view this job. ' + 'x '.repeat(200), from: 'chrome' }); } catch (e) { threw = e.message; }
ok(/sign-in or warning/.test(threw) && STOP_WORDS.test('Let\'s do a quick security check'), 'stop: a sign-in or warning page is not saved and stops the day');
const saved = saveText({ store: {}, state: { read: 0 }, id: '1000', text: TEXT, from: 'chrome', day: '2026-12-12' });
ok(saved.store['id:1000'].from === 'chrome' && saved.state.read === 1, 'save: a real posting is kept in pick_texts with its reader');

// ---- 1b: an alert email that carries the whole description gives the role its text ----
const S = new Function('$', R('_helpers.js') + '\n' + R('_careers.js') + '\n' + R('_sources.js') + '\nreturn { alertCards, srcCleanLink, srcJobKey, srcQueueKey, srcAgoDays };')(n => one(n === 'Config' ? C : {}));
const body = 'You will gather requirements, map processes and write user stories for our finance teams. '.repeat(8);
const mail = `<html><body><a href="https://jobs.example-board.test/view/777">Business Analyst</a><br>Fictional Ledger Ltd<br>London, UK<br>${body}<br></body></html>`;
const card = S.alertCards(mail, /example-board\.test\/view/)[0] || {};
ok(card.title === 'Business Analyst' && card.alert_text.length >= C.sources.alert_full_chars && /user stories/.test(card.alert_text),
  'alert text: the card keeps the description an alert email carries (used as the posting text at alert_full_chars)');
const short = S.alertCards('<a href="https://jobs.example-board.test/view/778">Data Analyst</a><br>Fictional Co<br>London<br>', /example-board\.test\/view/)[0] || {};
ok((short.alert_text || '').length < C.sources.alert_full_chars, 'alert text: a card with only title, company and place is not taken as the posting text');

// ---- 2: UK client placement (Skilled Worker SW 5.6) ----
const place = 'Fictional Talent is a consultancy providing specialist talent to banks. Client Industry: Banking & Financial Services. You will gather requirements and map processes.';
ok(!!H.ukPlacement(place, 'Fictional Talent'), 'placement: a consultancy placing its hire at a client is found');
ok(!H.ukPlacement(place, 'Accenture'), 'placement: a consultancy whose own staff work at clients (client_placement_exempt) is not');
ok(H.UK_PLACEMENT_HOLD === 'UK: placed at a client (Skilled Worker SW 5.6 bars sponsoring a hire to a third party)', 'placement: the hold reason names SW 5.6');
const g = H.ukGate({ title: 'Business Analyst', description: place, company: 'Fictional Talent', job_market: 'UK', salary: '£45,000' },
  { soc_code: '2431', soc_second: '2433', soc_confidence: 0.9, soc_evidence: 'gather requirements and map processes', soc_share: 80 }, 90,
  { code: '2431', confidence: 0.9, quote: 'gather requirements and map processes' });
ok(g.hold.startsWith(H.UK_PLACEMENT_HOLD) && g.uk.not_pick, 'placement: a UK role placed at a client is held and never a pick');

// ---- 3: discovery's UK titles ----
const ukDisc = (C.discovery.searches || []).filter(s => /UK/.test(s.name || '') || (s.markets || []).includes('UK') || s.market === 'UK');
const kws = ukDisc.flatMap(s => s.keywords || []);
ok(kws.length > 0 && kws.every(k => H.ukTitleClass(k).cls !== 'hard_hold'), 'discovery: no UK search title is held by title (hard_hold)');
ok(['GTM Engineer', 'AI Automation Engineer', 'Forward Deployed Engineer'].every(k => kws.includes(k)), 'discovery: the core-lane titles are searched in the UK');

// ---- 6: the core lane's tie-break (2134/2139 above 2133 at the same fit) ----
const core = (id, code, fit = 90) => ({ id, uk_lane: 'Core', uk_code: code, fit, uk_level: 'Likely RQF 6', notes: '', market: 'UK', role: 'GTM Engineer' });
const arr = H.ukArrange([core('a', '2133'), core('b', '2139'), core('c', '2134')]).map(r => r.id);
ok(arr.join() === 'c,b,a', 'tie-break: at the same fit 2134, then 2139, then 2133');
ok(H.ukArrange([core('a', '2133', 95), core('c', '2134', 90)]).map(r => r.id)[0] === 'a', 'tie-break: only at the same fit (fit still decides)');

// ---- fix b (12 Dec), 3: Glassdoor alert emails (fictional cards in Glassdoor's shape: company, rating, title, place, pay, age) ----
const gdLink = (id, pos) => `https://emea01.safelinks.protection.outlook.com/?url=${encodeURIComponent(`https://www.glassdoor.co.uk/partner/jobListing.htm?pos=${pos}&guid=abc&uido=USERID123&jobListingId=${id}&jrtk=TOKEN&utm_source=jobalert`)}&data=x`;
const gdMail = `<html><body><table><tr><td><a href="${gdLink('1010000000001', 101)}"><img src="logo.png"></a></td><td><a href="${gdLink('1010000000001', 101)}">Fictional Ledger Ltd</a><br>4.1 ★<br>GTM Engineer<br>London, England<br>£50k - £70k (Glassdoor Est.)<br>22h</td></tr>`
  + `<tr><td><a href="${gdLink('1010000000002', 102)}">Example Robotics</a><br>AI Automation Engineer<br>Manchester, England<br>£60k - £75k (Employer Est.)<br>4d</td></tr></table>`
  + `<a href="https://www.glassdoor.co.uk/Job/london-gtm-engineer-jobs-SRCH_IL.0,6.htm?ja=1">See all jobs</a></body></html>`;
const gdS = C.sources.alerts.senders.find(x => x.name === 'Glassdoor') || {};
ok(gdS.from === 'noreply@glassdoor.com' && gdS.company_first && /job alert/.test(gdS.subject) && (gdS.markets || []).join() === 'UK', 'glassdoor: the sender, its subject filter and company-first cards are in Config');
const gd = S.alertCards(gdMail, new RegExp(gdS.link, 'i'), { company_first: true });
ok(gd.length === 2, 'glassdoor: each job card in one email is its own role (job listing ID, not the shared page address)');
ok(gd[0] && gd[0].company === 'Fictional Ledger Ltd' && gd[0].title === 'GTM Engineer' && gd[0].location === 'London, England' && gd[0].ago_days === 0,
  'glassdoor: company, title and place read in Glassdoor\'s order; the rating line is skipped; "22h" is today');
ok(gd[0] && gd[0].salary === '' && gd[1] && /£60k - £75k/.test(gd[1].salary) && !/Est/.test(gd[1].salary) && gd[1].ago_days === 4,
  'glassdoor: a "(Glassdoor Est.)" pay is not used, an "(Employer Est.)" range is; "4d" is 4 days');
const clean1 = S.srcCleanLink(gd[0] ? gd[0].link : '');
ok(clean1 === 'https://www.glassdoor.co.uk/job-listing/j?jl=1010000000001' && !/uido|jrtk|USERID/.test(clean1), 'glassdoor: the link keeps only the job listing ID (no user ID or tracking token)');
ok(S.srcJobKey(clean1) === 'glassdoor:1010000000001' && S.srcQueueKey(clean1) === 'src:glassdoor:1010000000001' && S.srcQueueKey('https://uk.indeed.com/viewjob?jk=abcdef1234') === 'src:indeed:abcdef1234'
  && S.srcQueueKey('https://jobs.example-board.test/view/1') === '', 'glassdoor: job key and queue key (Glassdoor and Indeed only)');

// ---- fix b, 2: stops per reader, Glassdoor/Indeed pages the logged-out reader could not read go to the signed-in Chrome ----
const q3 = { rows: [{ id: '911', reader: 'chrome', linkedin: 'https://www.linkedin.com/jobs/view/4000000011/', link: '' },
  { id: 'src:glassdoor:1010000000001', reader: 'browser', link: 'https://www.glassdoor.co.uk/job-listing/j?jl=1010000000001' },
  { id: '912', reader: 'browser', link: 'https://careers.example-board.test/job/912' }] };
const st0 = { date: '2026-12-12', read: 0, by: {}, stops: {}, failed: {} };
ok(leftToday({ queue: q3, store: {}, state: st0, reader: 'chrome' }).map(x => x.id).join() === '911', 'chrome: before the browser reader tries it, a Glassdoor page is not on the Chrome list');
const st1 = failState(st0, 'src:glassdoor:1010000000001', 'challenge page (logged out)');
ok(leftToday({ queue: q3, store: {}, state: st1, reader: 'chrome' }).map(x => x.id).join() === '911,src:glassdoor:1010000000001', 'chrome: a Glassdoor page the logged-out reader could not read goes to the signed-in Chrome list');
ok(leftToday({ queue: q3, store: {}, state: st1, reader: 'browser' }).map(x => x.id).join() === '912', 'browser: a failed page is not tried again by the browser reader today');
const st2 = stopState(st1, 'browser reader: 403 at careers.example-board.test', 'browser');
ok(stoppedFor(st2, 'browser') && !stoppedFor(st2, 'chrome') && leftToday({ queue: q3, store: {}, state: st2, reader: 'chrome' }).length === 2 && leftToday({ queue: q3, store: {}, state: st2, reader: 'browser' }).length === 0,
  'stop: a block the browser reader meets stops only that reader; the Chrome read goes on');
const st3 = stopState(st0, 'LinkedIn security check', 'chrome');
ok(leftToday({ queue: q3, store: {}, state: st3, reader: 'chrome' }).length === 0 && leftToday({ queue: q3, store: {}, state: st3, reader: 'browser' }).length === 2, 'stop: a LinkedIn warning in Chrome stops the Chrome read only');
ok(leftToday({ queue: q3, store: {}, state: { ...st0, read: 24 }, reader: 'chrome' }).length === 1, 'cap: the daily cap stays shared by both readers');

// ---- fix b, 2: no pack (and no apply mark) for a UK role whose posting text is pending ----
const ukRow = { id: '920', market: 'UK', company: 'Fictional Ledger Ltd', role: 'GTM Engineer' };
ok(!packGate({ ...ukRow, uk_code_check: 'not checked yet (posting text pending)' }).ok, 'pack: a UK row labelled "posting text pending" gets no pack');
ok(!packGate({ ...ukRow, Notes: 'UK job code: not checked yet (posting text pending)' }).ok, 'pack: the pending Notes line alone (no UK level yet) also stops the pack');
ok(!packGate({ ...ukRow, uk_skill_level: 'Likely RQF 6' }, { text: 'short' }).ok, 'pack: a UK row with no posting text gets no pack');
ok(packGate({ ...ukRow, uk_skill_level: 'Likely RQF 6', uk_code_check: 'two checks agree' }, { text: TEXT }).ok, 'pack: a UK row with its text and Likely RQF 6 is built');
ok(!packGate({ ...ukRow, uk_skill_level: 'Borderline' }, { text: TEXT }).ok, 'pack: a Borderline UK row is never built');
ok(packGate({ id: '921', market: 'UAE', role: 'Business Analyst' }).ok, 'pack: other markets are not touched');
const B = R('build_run_output.js'), PF = R('picks_file.js');
ok(/srcQueueKey\(u\)\)/.test(B) && /source_max/.test(B) && /src_texts/.test(R('pick_texts_known.js')) && /queuedText/.test(R('sources_done.js')),
  'queue: waiting Glassdoor and Indeed roles join the queue and their text comes back to the next run');
ok(/uk_code_check: v\('UK Code Check'\)/.test(R('_helpers.js')) && /!v\('UK Code Check'\)/.test(R('_helpers.js')), 'pipeline.json: a pending UK row keeps its UK Code Check label');

// ---- 12 Dec 2026 (fix c): the planner, a third reader ----
{
  const queue = { rows: [
    { id: '901', reader: 'chrome', linkedin: 'https://www.linkedin.com/jobs/view/1/', link: '', uk: true },
    { id: '902', reader: 'browser', link: 'https://www.glassdoor.co.uk/job-listing/j?jl=1010000000002' },
    { id: '903', reader: 'browser', link: 'https://example.test/jobs/3' }] };
  const jd = 'GTM automation role. '.repeat(30);
  let st = failState({ date: 'x', read: 0, by: {} }, '902', 'challenge page');
  const ids = r => leftToday({ queue, store: {}, state: st, reader: r }).map(q => q.id).join(',');
  ok(READERS.includes('planner') && ids('planner') === ids('chrome') && ids('planner') === '901,902', 'planner: lists the same signed-in entries as chrome (LinkedIn, and a Glassdoor page the browser reader failed on)');
  const r = saveText({ store: {}, state: st, id: '901', text: jd, from: 'planner' });
  ok(r.store['id:901'].from === 'planner' && r.state.by.planner === 1 && r.state.read === 1, 'planner: save stores the text like chrome and counts toward the shared cap');
  ok(leftToday({ queue, store: {}, state: { ...st, read: 40 }, reader: 'planner' }).length === 0, 'planner: the shared daily cap of 40 applies');
  const sp = stopState(st, 'LinkedIn warning', 'planner');
  ok(stoppedFor(sp, 'planner') && !stoppedFor(sp, 'chrome') && ids('chrome') === '901,902' && leftToday({ queue, store: {}, state: sp, reader: 'planner' }).length === 0
    && leftToday({ queue, store: {}, state: sp, reader: 'chrome' }).length === 2, 'planner: its stop is its own (Chrome and the browser reader go on)');
  const sc = stopState(st, 'CAPTCHA', 'chrome');
  ok(leftToday({ queue, store: {}, state: sc, reader: 'planner' }).length === 2, 'planner: a Chrome stop at 09:00 leaves the planner free to read at 09:30');
  const fp = failState(st, '901', 'page did not load', 'planner');
  ok(leftToday({ queue, store: {}, state: fp, reader: 'planner' }).map(q => q.id).join(',') === '902' && leftToday({ queue, store: {}, state: fp, reader: 'chrome' }).length === 2,
    'planner: a page it failed on is not offered to it again today (Chrome may still try it)');
  let wall = false; try { saveText({ store: {}, state: st, id: '901', text: 'Sign in to see this job. Join now. '.repeat(12), from: 'planner' }); } catch { wall = true; }
  ok(wall, 'planner: a sign-in page is not saved');
  // the CLI from a plain shell (no Claude Code environment, PATH without Anaconda's sqlite3)
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'tqp-'));
  fs.writeFileSync(path.join(d, 'text_queue.json'), JSON.stringify(queue)); fs.writeFileSync(path.join(d, 'pick_texts.json'), '{}'); fs.writeFileSync(path.join(d, 'jd.txt'), jd);
  const cli = (...a) => { try { return { code: 0, out: execFileSync(process.execPath, ['tools/text_queue.mjs', ...a, '--dir', d], { env: { HOME: os.homedir(), PATH: '/usr/bin:/bin' }, stdio: ['ignore', 'pipe', 'pipe'] }).toString() }; }
    catch (e) { return { code: e.status, out: String(e.stdout || '') + String(e.stderr || '') }; } };
  const l = cli('list', '--reader', 'planner'), sv = cli('save', '901', path.join(d, 'jd.txt'), '--from', 'planner');
  ok(SQLITE && /901\tchrome/.test(l.out) && (sv.code === 0 || /n8n run is going/.test(sv.out)) && (sv.code !== 0 || JSON.parse(fs.readFileSync(path.join(d, 'pick_texts.json'), 'utf8'))['id:901'].from === 'planner'),
    `planner: list and save work from a plain shell (PATH /usr/bin:/bin; sqlite3 ${SQLITE || 'missing'})`);
  cli('stop', 'warning (test)', '--reader', 'planner');
  ok(cli('save', '901', path.join(d, 'jd.txt'), '--from', 'planner').code !== 0 && /STOPPED: planner: warning \(test\)$/m.test(cli('list', '--reader', 'chrome').out.split('\n')[0]), 'planner: after its stop the CLI refuses its saves; the stop names the planner only');
  fs.rmSync(d, { recursive: true, force: true });
}

// a closed queue entry leaves every list; the planner's drop folder is saved by the fix task
{
  const queue = { rows: [{ id: 'src:linkedin:4000000001', reader: 'chrome', company: 'Example Co', role: 'Revenue Associate' }, { id: '902', reader: 'chrome' }, { id: '903', reader: 'browser', link: 'https://jobs.example.com/1' }] };
  const st = { date: '2026-12-13', read: 0, by: {}, stops: {}, failed: {} };
  const closed = closeEntry({}, 'src:linkedin:4000000001', 'LinkedIn: No longer accepting applications', 'planner', '2026-12-13');
  ok(leftToday({ queue, store: {}, state: st, reader: 'chrome', closed }).map(q => q.id).join() === '902' && leftToday({ queue, store: {}, state: st, reader: 'planner', closed }).map(q => q.id).join() === '902',
    'closed: a closed entry is off the Chrome and planner lists');
  const dr = parseDrop('URL: https://www.linkedin.com/jobs/view/4000000002/\r\nAbout the job\nWe are hiring.');
  ok(dr.link === 'https://www.linkedin.com/jobs/view/4000000002/' && dr.text === 'About the job\nWe are hiring.', 'drop: first line "URL: <link>", then the job text');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'tqd-')), drop = path.join(d, 'drop'), day = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  fs.mkdirSync(path.join(drop, day), { recursive: true });
  fs.writeFileSync(path.join(d, 'text_queue.json'), JSON.stringify(queue)); fs.writeFileSync(path.join(d, 'pick_texts.json'), '{}');
  fs.writeFileSync(path.join(drop, day, '902.txt'), 'URL: https://www.linkedin.com/jobs/view/4000000003/\n' + 'Revenue operations role with HubSpot reporting. '.repeat(12));
  fs.writeFileSync(path.join(drop, day, 'src:linkedin:4000000001.txt'), 'URL: x\n' + 'text '.repeat(100));
  const cli = (...a) => { try { return { code: 0, out: execFileSync(process.execPath, ['tools/text_queue.mjs', ...a, '--dir', d], { env: { HOME: os.homedir(), PATH: '/usr/bin:/bin' }, stdio: ['ignore', 'pipe', 'pipe'] }).toString() }; }
    catch (e) { return { code: e.status, out: String(e.stdout || '') + String(e.stderr || '') }; } };
  cli('closed', 'src:linkedin:4000000001', 'No longer accepting applications', '--reader', 'planner');
  ok(!/src:linkedin:4000000001/.test(cli('list', '--reader', 'chrome').out), 'closed: the CLI keeps it off the list');
  const r = cli('drop', '--drop', drop);
  if (r.code === 3) ok(/n8n run is going/.test(r.out), 'drop: refused while a run is going (run going now)');
  else {
    const store = JSON.parse(fs.readFileSync(path.join(d, 'pick_texts.json'), 'utf8'));
    ok(store['id:902'] && store['id:902'].from === 'planner' && /4000000003/.test(store['id:902'].link) && fs.existsSync(path.join(drop, day, 'done', '902.txt')) && !fs.existsSync(path.join(drop, day, '902.txt')),
      'drop: a planner file is saved with --from planner and moved to done/');
    ok(!store['id:src:linkedin:4000000001'] && fs.existsSync(path.join(drop, day, 'done', 'src:linkedin:4000000001.txt')), 'drop: a closed entry is moved to done/ and not saved');
    ok(/1 of 2 saved; today 1 of/.test(r.out), 'drop: the count is printed');
  }
  fs.rmSync(d, { recursive: true, force: true });
}
// the browser reader's queue-only pass after the run
{
  const BR = fs.readFileSync(path.join(root, 'tools/browser_reader.mjs'), 'utf8'), INS = fs.readFileSync(path.join(root, 'tools/catchup/install_browser_reader.sh'), 'utf8');
  ok(/QUEUE_ONLY \? 'browser_queue\.json'/.test(BR) && /if \(QUEUE_ONLY\) sites = \[\]/.test(BR) && /not today: the run has not written today's queue/.test(BR) && /closed: TQ\.closedOf\(dir\)/.test(BR),
    'browser reader: --queue-only reads only today\'s queue, after the run, and leaves closed entries');
  ok(/com\.jobsearchagent\.browserqueue/.test(INS) && /--queue-only/.test(INS) && /<integer>8<\/integer><key>Minute<\/key><integer>35/.test(INS), 'install: the 08:35 queue-only job');
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
