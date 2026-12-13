// Checks the 4 Dec 2026 early fix request outside n8n, on made-up postings: no UK search slots spent on SALES titles
// (Indeed SALES queries only on the UAE and Saudi turns, Sales2 retired, the UK LinkedIn search without Account Executive),
// your own Job Links never dropped by a rule (excluded and dropped titles, the engineer filter, freshness: kept with a
// Notes line naming the rule), and a LinkedIn 404 on a job page meaning the posting was removed (LinkedIn goes on).
// Usage: node test/check_rules_19.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-04T02:45:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => '2026-12-04', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const FixedDate = class extends Date { static now() { return NOW; } };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'test' }, $now, () => one({}), FixedDate)[0].json;
C.uk_job_code = { ...C.uk_job_code, enabled: true, new_entrant: true };   // the public copy ships the UK job code check off
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };

// ---- item 2: UK search slots ----
const AP = C.sources.apify, I = AP.indeed, plan = read('sources_plan.js');
const qLine = (plan.match(/const indeedQ = [^\n]+/) || [''])[0];
const indeedQ = qLine ? new Function('I', qLine + '\nreturn indeedQ;')(I) : () => I.queries;
const uk = indeedQ('UK'), uae = indeedQ('UAE'), ksa = indeedQ('Saudi Arabia');
ok(!!qLine && !uk.includes('account executive') && ['account manager', 'account executive'].every(q => uae.includes(q) && ksa.includes(q)),
  'Indeed: the SALES queries go only on the UAE and Saudi Arabia turns; the UK turn never asks Account Executive (12 Dec 2026: its own list)');
ok(uk === I.uk_queries && uae.length === I.queries.length && I.max_results === 60 && I.est_usd_per_run === 0.033,
  'Indeed: same max_results and cost per run; the UK turn asks the UK list (12 Dec 2026)');
ok(/query: JSON\.stringify\(indeedRun\(market\)\)/.test(plan) && /const fq = indeedQ\(market\)/.test(plan) && /indeedQ\(market\), n = /.test(plan), 'Plan Sources uses the per-market queries for Indeed and its fallback');
const s2 = AP.searches.find(s => s.name === 'Sales2');
ok(!!s2 && !!s2.retired && /\.filter\(x => !x\.retired\)/.test(plan), 'Sales2 is marked retired and Plan Sources never runs a retired search');
const runs = AP.searches.filter(s => !s.retired).flatMap(s => s.markets.map(m => s.name + ' ' + m));
ok(!runs.some(r => /^Sales2/.test(r)) && runs.includes('Sales4 UAE') && runs.includes('Sales4 Saudi Arabia') && !AP.searches.filter(s => !s.retired && s.markets.includes('UK')).some(s => s.titles.includes('Account Executive')),
  'Apify LinkedIn: no UK search asks for Account Executive (12 Dec 2026: Account Manager is the 3556 lane); the Gulf Sales4 search stays');
const liUKs = C.sources.linkedin.searches.filter(s => s.market === 'UK'), liUK = liUKs[0];
ok(!liUKs.some(s => s.titles.includes('Account Executive') || s.titles.includes('Marketing Automation')) && /London/.test(liUK.location) && liUK.titles.includes('GTM Engineer'),
  'LinkedIn public search UK (12 Dec 2026): the core lane in London first; no Account Executive or Marketing Automation');
ok(AP.searches.filter(s => !s.retired).reduce((n, s) => n + s.markets.length, 0) < AP.searches.reduce((n, s) => n + s.markets.length, 0), 'Apify: one search URL fewer a run (cost does not rise)');

// ---- item 3: your own Job Links ----
const filt = read('filter_postings.js').replace('//@helpers', () => read('_helpers.js'));
const desc = 'You will build reports and dashboards for the commercial team, work with sales leaders and keep the CRM clean. '.repeat(4);
const post = (id, title, extra = {}) => ({ job_id: id, title, description: desc, url: 'https://jobs.example/' + id, location: 'London, United Kingdom',
  posted_date: '2026-12-03', posted_ms: Date.parse('2026-12-03T09:00:00Z'), date_trusted: true, date_source: 'greenhouse.first_published', age_days: 1, ...extra });
const old = { posted_date: '2026-11-01', posted_ms: Date.parse('2026-11-01T09:00:00Z'), age_days: 33 };
const postings = [
  post('am', 'Account Manager', { pinned: true }), post('am2', 'Account Manager'),
  post('bi', 'BI Analyst', { pinned: true }), post('bi2', 'BI Analyst'),
  post('fa', 'Financial Analyst', { pinned: true }), post('fa2', 'Financial Analyst'),
  post('de', 'Data Engineer', { pinned: true }), post('de2', 'Data Engineer'),
  post('ra', 'Reporting Analyst', { pinned: true }),
  post('old', 'Business Analyst', { pinned: true, ...old }), post('old2', 'Business Analyst', old),
  post('nod', 'Business Analyst', { pinned: true, posted_ms: null, posted_date: '', date_trusted: false, date_source: 'none' })
];
const state = { company: 'Northwind Retail', domain: 'northwind.example', market: 'UK', tracks: ['BA', 'GTM', 'SALES'], linkedin_name: 'Northwind Retail', startup: false, sector: 'Retail',
  holds: [], stats: {}, postings, sponsor: { status: 'Yes', why: 'test' } };
let F = null;
try { F = new Function('$input', '$', filt)(one(state), n => n === 'Config' ? one(C) : one({}))[0].json; } catch (e) { console.log('filter error: ' + e.message); }
if (F) {
  if (process.env.DEBUG) console.log(JSON.stringify((F.postings || []).map(p => [p.job_id, p.location_note])), JSON.stringify(F.holds.map(h => h.reason)));
  const kept = id => (F.postings || []).find(p => p.job_id === id);
  const note = id => (kept(id) || {}).location_note || '';
  ok(kept('am') && kept('am2') && !/SALES track: Gulf only/i.test(note('am') + note('am2')), 'a UK Account Manager title goes to the 3556 checker (12 Dec 2026): kept from a search too, no Gulf-only note');
  ok(kept('bi') && /Excluded title \(bi analyst\): your own Job Link, kept\./.test(note('bi')) && !kept('bi2'), 'own BI Analyst link kept with "Excluded title (bi analyst)"; otherwise dropped');
  ok(kept('fa') && /Excluded title \(financial analyst\)/.test(note('fa')) && !kept('fa2'), 'own link with a title dropped on 3 Dec (financial analyst) kept with the note');
  ok(kept('ra') && /Excluded title \(reporting analyst\)/.test(note('ra')), 'own Reporting Analyst link kept with the note');
  ok(kept('de') && /Engineer title \(engineer filter\): your own Job Link, kept\./.test(note('de')) && !kept('de2'), 'own Data Engineer link kept with the engineer-filter note; otherwise dropped');
  ok(kept('old') && /Too old \(posted 2026-11-01; freshness 7 days\): your own Job Link, kept\./.test(note('old')) && !kept('old2'), 'own link posted 33 days ago kept with the freshness note; otherwise dropped');
  ok(kept('nod') && /Date unknown: your own Job Link, kept\./.test(note('nod')), 'own link with no posting date kept with "Date unknown"');
} else ok(false, 'Filter Postings ran');
const H = new Function('$', read('_helpers.js') + '\nreturn { finalCheckWhy };')(n => one(n === 'Config' ? C : {}));
ok(H.finalCheckWhy({ pinned: true, posted_date: '2026-10-01' }) === '' && /Too old/.test(H.finalCheckWhy({ posted_date: '2026-10-01' })), 'final check: your own Job Link passes whatever its date');

// ---- ATS request E (4 Dec 2026): your own Job Links kept by the years and required-language rules ----
{
  const yDesc = desc + 'You will need 5+ years of experience in commercial analytics.';
  const lDesc = desc + 'Fluency in Arabic is required for this role.';
  const ps = [post('y5', 'Business Analyst', { pinned: true, description: yDesc }), post('y5b', 'Business Analyst', { description: yDesc }),
    post('ar', 'Business Analyst', { pinned: true, description: lDesc }), post('arb', 'Business Analyst', { description: lDesc })];
  let FE = null;
  try { FE = new Function('$input', '$', filt)(one({ ...state, postings: ps, holds: [] }), n => n === 'Config' ? one(C) : one({}))[0].json; } catch (e) { console.log('filter error: ' + e.message); }
  const k = id => (FE && FE.postings || []).find(p => p.job_id === id);
  if (process.env.DEBUG && FE) console.log(JSON.stringify(FE.postings.map(p => [p.job_id, p.location_note])), JSON.stringify(FE.holds.map(h => h.reason)));
  ok(!!FE && k('y5') && /Asks 5\+ years \(your limit 3\): your own Job Link, kept\./.test(k('y5').location_note) && !k('y5b') && FE.holds.some(h => /years_required: 5\+/.test(h.reason)),
    'Filter Postings: own link asking 5+ years kept with "Asks 5+ years (your limit 3): your own Job Link, kept."; the same role from a search is held');
  ok(!!FE && k('ar') && /Requires Arabic: your own Job Link, kept\./.test(k('ar').location_note) && !k('arb') && FE.holds.some(h => /language: Arabic required/.test(h.reason)),
    'Filter Postings: own link requiring Arabic kept with "Requires Arabic: your own Job Link, kept."; the same role from a search is held');

  const gates = read('score_gates.js').replace('//@helpers', () => read('_helpers.js'));
  const runGates = (postings, replies) => new Function('$input', '$', gates)(one({ company: 'Northwind Retail', domain: 'northwind.example', market: 'UK', tracks: ['BA'], linkedin_name: 'Northwind Retail',
    startup: false, holds: [], stats: { llm_calls: 0 }, postings, candidates: [], links: {}, searches_run: [], llm_ok: true, llm_attempts: 1, llm_started_ms: Date.now(), llm_model_used: 'test',
    llm_response: { choices: [{ message: { content: JSON.stringify({ postings: replies }) } }] } }), n => n === 'Config' ? one(C) : one({}))[0].json;
  const P = (id, pinned, d) => ({ job_id: id, title: 'Business Analyst', description: d, url: 'https://jobs.example/g' + id, pinned, job_market: 'UK', market_rank: 1, track: 'BA',
    posted_date: '2026-12-03', age_days: 1, date_source: 'greenhouse.first_published' });
  const crit = { track_match: { points: 30, evidence: 'e' }, seniority_fit: { points: 25, evidence: 'e' }, skills_overlap: { points: 25, evidence: 'e' }, domain_relevance: { points: 20, evidence: 'e' } };
  const R = (id, flags) => ({ job_id: id, criteria: crit, fit_score: 100, fit_reason: 'r', eligibility_flags: flags, missing_info: [], contacts: [] });
  const yF = [{ type: 'years', quote: '5+ years of experience in commercial analytics', years: 5 }], lF = [{ type: 'language', quote: 'Fluency in Arabic is required' }];
  let G = null;
  try { G = runGates([P('gy', true, yDesc), P('gyb', false, yDesc), P('gl', true, lDesc), P('glb', false, lDesc)], [R('gy', yF), R('gyb', yF), R('gl', lF), R('glb', lF)]); } catch (e) { console.log('gates error: ' + e.message); }
  const out = id => (G && G.roles_out || []).find(r => r.job_id === id);
  if (process.env.DEBUG && G) console.log(JSON.stringify(G.roles_out.map(r => [r.job_id, r.tier, r.flag_note])), JSON.stringify(G.holds.map(h => h.reason)));
  ok(!!G && out('gy') && /Asks 5\+ years \(your limit 3\): your own Job Link, kept\./.test(out('gy').flag_note) && !out('gyb') && G.holds.some(h => /5\+/.test(h.reason)),
    'Score & Gates: own link asking 5+ years is scored and kept with the note; the same role from a search is held');
  ok(!!G && out('gl') && /Requires Arabic: your own Job Link, kept\./.test(out('gl').flag_note) && !out('glb') && G.holds.some(h => /Arabic/.test(h.reason)),
    'Score & Gates: own link requiring Arabic is scored and kept with the note; the same role from a search is held');
  const HP = new Function('$', read('_helpers.js') + '\nreturn { pickWhy, ownKeptNote };')(n => one(n === 'Config' ? C : {}));
  const base = { id: 9, tier: 'A', fit: 92, status: 'Shortlisted', market: 'Ireland', track: 'BA', role: 'Business Analyst', company: 'Northwind Retail', posted: 46358, has_text: true };
  const day = 46360;
  const w0 = HP.pickWhy({ ...base, notes: '' }, day), w1 = HP.pickWhy({ ...base, notes: 'Asks 5+ years (your limit 3): your own Job Link, kept.' }, day), w2 = HP.pickWhy({ ...base, notes: 'x\nRequires Arabic: your own Job Link, kept.' }, day);
  ok(w0 === '' && /own link kept/.test(w1) && /own link kept/.test(w2), `never an automatic pick on those grounds (pickWhy: "${w0}", "${w1}", "${w2}")`);
}

// ---- item 6: LinkedIn 404 ----
const li = read('sources_linkedin.js');
ok(/status === 404 && \/\\\/jobs\\\/view\\\/\/\.test\(url\)\) \{ const e = new Error\('HTTP 404 \(posting removed\)'\); e\.gone = true; throw e; \}/.test(li), 'a 404 on a /jobs/view/ page is "posting removed" (not an error that stops LinkedIn)');
ok(/if \(e\.gone\) \{ open_check\.not_checked\.push\(\{ id: q\.id, company: q\.company, why: 'not checked: 404 \(posting removed\)' \}\)/.test(li) && /if \(e\.gone\) \{ m\.li_gone = true;[^\n]*continue; \}/.test(li),
  'open check marks the row "not checked: 404 (posting removed)" and job pages go on to the next page');
ok(/status === 999 \|\| status === 429 \|\| status === 403\) throw new Error/.test(li) && li.indexOf('e.gone = true') > li.indexOf("sign-in wall or bot check (title"), 'a 429, 403/999 or a sign-in wall still stops LinkedIn (checked before the 404 rule)');
ok(/gone: 404, posting removed/.test(read('sources_done.js')), 'the (sources) line counts the removed postings');

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
