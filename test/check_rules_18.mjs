// Checks the 3 Dec 2026 rules request (approved by the user 22:33) outside n8n: the same-company sweep, automation engineer
// titles, the new search titles and BI titles no longer targeted. Made-up names only.
// Usage: node test/check_rules_18.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const items = arr => ({ first: () => ({ json: arr[0] }), all: () => arr.map(j => ({ json: j })) });
const NOW = Date.parse('2026-12-03T08:00:00Z');
const FixedDate = class extends Date { static now() { return NOW; } };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, { toFormat: () => '2026-12-03', toMillis: () => NOW }, () => one({ mode: 'live' }), FixedDate)[0].json;
C.uk_job_code = { ...C.uk_job_code, enabled: true, new_entrant: true };   // the public copy ships the UK job code check off
const C2 = { ...C, dream_targets: ['Orbitline Labs'] };
const H = new Function('$', read('_helpers.js') + '\nreturn { excludedTitle, titleTrack, trackFromText, freshDaysOf, lc, pmDreamHold, pickWhy, xlDate };')(n => one(n === 'Config' ? C2 : {}));
const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const tracks = Object.keys(C.tracks);
const ex = t => H.excludedTitle(H.lc(t)), tt = t => H.titleTrack(t, tracks);

// 0. version
ok(/^score-v(4[6-9]|[5-9]\d)$/.test(C.prompt_versions.score), 'score version bumped to score-v46 or later');

// 2. automation engineer titles
for (const t of ['AI and Automation Engineer', 'Marketing Automation Engineer', 'Workflow Automation Engineer', 'AI & Automation Engineer', 'GTM Automation Engineer', 'Automation Engineer'])
  ok(!ex(t) && tt(t) === 'GTM', `"${t}" is allowed and GTM`);
ok(!ex('AI Marketing Automation Specialist') && tt('AI Marketing Automation Specialist') === 'GTM', '"AI Marketing Automation Specialist" is GTM');
for (const t of ['Test Automation Engineer', 'QA Automation Engineer', 'Industrial Automation Engineer', 'Software Engineer', 'Machine Learning Engineer', 'Data Platform Engineer', 'DevOps Engineer', 'Senior Software Engineer, Automation'])
  ok(!!ex(t), `"${t}" stays out (${ex(t)})`);
ok((C.engineer_titles_ok || []).length >= 9 && ['automation engineer', 'ai automation engineer', 'ai and automation engineer', 'ai & automation engineer', 'workflow automation engineer', 'gtm automation engineer', 'revops automation engineer', 'marketing automation engineer', 'business automation engineer'].every(x => C.engineer_titles_ok.includes(x)), 'all nine automation titles are in engineer_titles_ok');

// 4. BI titles
for (const t of ['BI Analyst', 'Business Intelligence Analyst', 'BI Data Analyst', 'Power BI Developer', 'BI Developer', 'BI Engineer', 'Senior BI Consultant', 'Reporting Analyst', 'Customer Insights Analyst', 'Sales Reporting Analyst'])
  ok(!!ex(t), `"${t}" is excluded`);
ok(!ex('Data Analyst') && tt('Data Analyst') === 'BA' && !ex('Business Analyst') && tt('Business Analyst') === 'BA', 'Data Analyst and Business Analyst are still BA');
ok(['business intelligence', 'bi analyst', 'reporting analyst', 'insights analyst'].every(k => !C.tracks.BA.includes(k)) && ['reporting analyst', 'insights analyst'].every(k => C.exclude_title_keywords.includes(k)), 'tracks.BA no longer lists business intelligence, bi analyst, reporting analyst or insights analyst (22:44); the last two are excluded');
ok(/Power BI/.test(JSON.stringify(C.fit_profile || C.profile || C.llm || C)) , 'Power BI is still named as a skill in Config');

// 3. search lists
const D = C.discovery, AP = C.sources.apify;
const gulfUk = ['UAE', 'Saudi Arabia', 'Qatar', 'UK'];
for (const m of gulfUk) {
  const kws = D.searches.filter(s => s.market === m).flatMap(s => s.keywords || []);
  // Marketing Automation is held by title in the UK (hard_hold), so the UK search leaves it out
  ok((m === 'UK' ? ['AI Automation', 'Automation Specialist'] : ['Marketing Automation', 'AI Automation', 'Automation Specialist']).every(k => kws.includes(k)) && (m !== 'UK' || !kws.includes('Marketing Automation')), `discovery: ${m} searches the automation titles (the UK without Marketing Automation, a held title)`);
}
const g13 = AP.searches.find(s => s.name === 'G13');
ok(g13 && ['Marketing Automation', 'AI Automation', 'Automation Specialist'].every(k => g13.titles.includes(k)), 'Apify G13 (UAE, Saudi Arabia, UK) lists the three automation titles');
ok(['marketing automation', 'ai automation', 'automation specialist'].every(k => JSON.stringify(AP.indeed).toLowerCase().includes(k)), 'Indeed queries include the three automation titles');
ok(AP.indeed.max_results === 60 && AP.indeed.est_usd_per_run === 0.033 && AP.stop_usd === 9, 'Indeed max results and cost per run unchanged; the monthly stop is $9.00 since 5 Dec 2026');
{ // the discovery query builder still fits and never cuts GTM Engineer or Revenue Operations
  const code = read('discovery_build.js').replace('//@helpers', read('_helpers.js'));
  const Cw = { ...C, discovery: { ...D, weekly_day: null } };
  const out = new Function('$', '$input', code)(n => items(n === 'Config' ? [Cw] : []), items([{}])).map(i => i.json).filter(x => x.q);
  const words = q => q.replace(/[()]/g, ' ').split(/\s+/).filter(Boolean).length;
  ok(out.length > 0 && out.every(x => words(x.q) <= (D.max_query_words || 32)), `discovery: all ${out.length} queries fit ${D.max_query_words || 32} words`);
  const from = x => D.searches.find(sc => sc.market === x.market && x.keywords.every(k => sc.keywords.includes(k)));
  ok(out.every(x => !from(x).keywords.includes('GTM Engineer') || x.keywords.includes('GTM Engineer')), 'discovery: GTM Engineer is never cut');
  ok(out.every(x => !from(x).keywords.includes('Revenue Operations') || x.keywords.includes('Revenue Operations')), 'discovery: Revenue Operations is never cut');
  ok(D.cut_order.slice(0, 3).join() === 'Market Intelligence,Automation Specialist,GTM Analyst' && D.cut_order[D.cut_order.length - 1] === 'Business Analyst' && !D.cut_order.some(c => /gtm engineer|revenue/i.test(c)), 'cut order drops the new titles first and Business Analyst last, never GTM Engineer or Revenue Operations');
  ok(out.every(x => !from(x).keywords.includes('Business Analyst') || x.keywords.includes('Business Analyst')), 'discovery: Business Analyst is kept in every query that had it');
}

// 6. titles no longer targeted (22:51)
const dropped = ['Financial Analyst', 'Commercial Finance Analyst', 'Pricing Manager', 'Risk Analyst', 'Risk Advisory Associate', 'Business Systems Analyst', 'Technology Consultant', 'Technology Analyst',
  'Junior Data Engineer', 'Associate Data Engineer', 'Analytics Engineer', 'Data Associate', 'Salesforce Consultant', 'Salesforce Functional Consultant', 'CRM Functional Consultant', 'HubSpot Consultant',
  'CRM Consultant', 'Deal Desk Analyst', 'Corporate Development Associate', 'Deals Analyst'];
for (const t of dropped) ok(!!ex(t), `item 6: "${t}" is excluded (${ex(t)})`);
ok(!['analytics engineer', 'junior data engineer', 'associate data engineer'].some(k => C.engineer_titles_ok.includes(k)), 'item 6: analytics and junior/associate data engineer are out of engineer_titles_ok');
const allTracks = Object.values(C.tracks).flat();
ok(!['financial analyst', 'commercial finance', 'pricing manager', 'risk analyst', 'risk advisory', 'business systems analyst', 'technology consultant', 'technology analyst', 'junior data engineer', 'associate data engineer',
  'data associate', 'salesforce consultant', 'salesforce functional consultant', 'crm functional consultant', 'hubspot consultant', 'crm consultant', 'deal desk', 'corporate development', 'deals analyst'].some(k => allTracks.includes(k)), 'item 6: none of them is in tracks');
const searchTitles = JSON.stringify([AP.searches, AP.indeed.queries, D.searches.map(s => s.keywords), C.sources.jsearch.searches]).toLowerCase();
ok(!/deal desk|financial analyst|business systems analyst/.test(searchTitles), 'item 6: Deal Desk, Financial Analyst and Business Systems Analyst are in no search list');
ok(!C.title_track_first.some(([k]) => k === 'business systems analyst'), 'item 6: business systems analyst is gone from title_track_first');
// 7. narrowed
ok(!C.tracks.BA.includes('analytics') && ['commercial analytics', 'sales analytics', 'marketing analytics', 'business analytics', 'product analytics', 'revenue analytics', 'growth analytics', 'customer analytics'].every(k => C.tracks.BA.includes(k)), 'item 7: bare "analytics" replaced by eight analytics phrases');
for (const t of ['People Analytics Analyst', 'Web Analytics Specialist', 'HR Analytics Associate']) ok(!tt(t), `item 7: "${t}" is no longer taken`);
for (const t of ['Commercial Analytics Associate', 'Customer Analytics Executive']) ok(tt(t) === 'BA', `item 7: "${t}" is BA`);
ok(H.pmDreamHold('Product Manager', 'Kestrel Apps') && H.pmDreamHold('Product Manager, Payments', 'Kestrel Apps'), 'item 7: plain Product Manager outside a dream target is held');
ok(!H.pmDreamHold('Product Manager', 'Orbitline Labs'), 'item 7: plain Product Manager at a dream target counts');
for (const t of ['Associate Product Manager', 'Junior Product Manager', 'APM', 'AI Product Manager', 'Product Operations Manager']) ok(!H.pmDreamHold(t, 'Kestrel Apps'), `item 7: "${t}" counts everywhere`);
ok(!!ex('Senior Product Manager') || /senior/i.test(JSON.stringify(C.senior_holds)), 'item 7: senior and lead filters still apply');
{ const today = H.xlDate('2026-12-03');
  const base = { status: 'Shortlisted', applied: '', tier: 'A', fit: 90, posted: today, added: today, market: 'UK', sponsor: 'Yes', has_text: true, track: 'PRODUCT', uk_level: 'Likely RQF 6', uk_check: 'two checks 2026-12-12: 2431 / 2431 (two checks agree)', uk_code: '2431', uk_lane: 'Professional' };   // a UK row needs its job code label
  ok(H.pickWhy({ ...base, role: 'Product Manager', company: 'Kestrel Apps' }, today) === 'product manager (dream targets only)' && H.pickWhy({ ...base, role: 'Product Manager', company: 'Orbitline Labs' }, today) === '', 'item 7: a plain Product Manager row is a pick only at a dream target'); }
for (const f of ['filter_postings.js', 'intake.js', '_sources.js', 'parse_jobs.js', 'board_check.js']) ok(/pmDreamHold\(/.test(read(f)), `item 7: ${f} applies the dream-target rule`);
// 8. added titles
for (const t of ['GTM Analyst', 'GTM Strategy Associate', 'Go-to-Market Strategy Analyst', 'Automation Analyst', 'AI Specialist']) ok(!ex(t) && tt(t) === 'GTM', `item 8: "${t}" is GTM`);
for (const t of ['Market Intelligence Analyst', 'Market Intelligence Associate']) ok(!ex(t) && tt(t) === 'BA', `item 8: "${t}" is BA`);
for (const m of gulfUk) { const kws = D.searches.filter(s => s.market === m).flatMap(s => s.keywords || []); ok((m === 'UK' ? ['GTM Analyst'] : ['GTM Analyst', 'Market Intelligence']).every(k => kws.includes(k)) && (m !== 'UK' || !kws.includes('Market Intelligence')), `item 8: discovery ${m} lists GTM Analyst${m === 'UK' ? ' (Market Intelligence is held by title in the UK, 12 Dec)' : ' and Market Intelligence'}`); }
ok(['GTM Analyst', 'Market Intelligence'].every(k => g13.titles.includes(k)) && AP.searches.find(s => s.name === 'B15').titles.includes('Market Intelligence') && ['gtm analyst', 'market intelligence'].every(k => AP.indeed.queries.includes(k)), 'item 8: Apify G13/B15 and Indeed list the new titles');

// 1. same-company sweep
ok(/sort\(\(a, b\) => b\.t - a\.t\)/.test(read('board_check_build.js')) && C.same_company_sweep.discover_max === 20, 'sweep discovery: newest Pipeline row first, 20 free page reads a run');
ok(C.same_company_sweep.enabled && C.same_company_sweep.days === 30 && C.same_company_sweep.recent_days === 14, 'sweep: on, roles within 30 days, companies with a row from the last 14 days');
ok(H.freshDaysOf({ sweep: { days: 30 } }) === 30 && H.freshDaysOf({}) === C.freshness_days && H.freshDaysOf(null) === C.freshness_days, 'freshDaysOf: 30 days for a sweep role, freshness_days otherwise');
const day = d => new Date(NOW - d * 864e5).toUTCString();
const rss = jobs => '<rss><channel>' + jobs.map(([id, t, d, city = 'London', country = 'United Kingdom']) => `<item><title>${t}</title><link>https://careers.lumenpass.example/jobs/${id}-x</link><pubDate>${day(d)}</pubDate><tt:locations><tt:location><tt:city>${city}</tt:city><tt:country>${country}</tt:country></tt:location></tt:locations><description>x</description></item>`).join('') + '</channel></rss>';
const xlDays = d => Math.floor((NOW - d * 864e5) / 864e5) + 25569;
const pipeline = [{ ID: 901, Company: 'Lumenpass', Status: 'Applied', Role: 'Data Analyst', Market: 'UK', 'Date Added': xlDays(3), 'Applied Date': xlDays(2), 'Job Link': 'https://www.linkedin.com/jobs/view/4000000001' }];
const targets = [{ Company: 'Lumenpass', Status: 'Researched', 'Careers Page': 'https://careers.lumenpass.example/', 'Website Domain': 'lumenpass.example', 'Track Fit': 'GTM, BA, SALES' }];
const feed = rss([[11, 'AI Marketing Automation Specialist', 13], [12, 'AI and Automation Engineer', 24], [13, 'Software Engineer', 5], [14, 'BI Analyst', 4], [15, 'Revenue Operations Analyst', 40], [16, 'Operations Analyst', 6, 'Berlin', 'Germany'], [17, 'Account Executive', 3], [18, 'Office Administrator', 3]]);
const pages = { 'https://careers.lumenpass.example/': '<html><script src="https://assets.teamtailor-cdn.com/x.js"></script><a href="https://careers.lumenpass.example/jobs">Jobs</a> teamtailor</html>', 'https://careers.lumenpass.example/jobs.rss': feed };
const http = async o => { const u = o.url || o.uri; if (pages[u] == null) return { statusCode: 404, body: '' }; return { statusCode: 200, body: pages[u], headers: {} }; };
const Cq = { ...C, careers_sites: { ...C.careers_sites, pause_ms: 0 } };
const nodes = { Config: [Cq], 'Read Pipeline': pipeline, 'Read Holds': [], 'Read Target Companies': targets, 'Read Suppression': [] };
const buildCode = read('board_check_build.js').replace('//@helpers', read('_helpers.js')).replace('//@careers', read('_careers.js'));
let b0;
try { b0 = (await new AsyncFn('$', '$input', buildCode).call({ helpers: { httpRequest: http } }, n => items(nodes[n] || []), items([{}]))).map(i => i.json); }
catch (e) { console.log('build error', e.stack); }
const head = (b0 || [])[0] || {};
ok((head.sweep || []).length === 1 && head.sweep[0].via_id == 901, 'sweep list: the company applied to two days ago, with its Pipeline ID');
ok((head.careers_sites || []).some(s => s.site && s.site.platform === 'teamtailor' && s.site.board === 'careers.lumenpass.example') && (head.sweep_found || []).some(x => x.platform === 'teamtailor'),
  'no board known: the Careers Page shows Teamtailor, and its site is read today');
const checkCode = read('board_check.js').replace('//@helpers', read('_helpers.js')).replace('//@careers', read('_careers.js'));
const nodes2 = { ...nodes, 'Build Board Checks': b0 || [] };
let r;
try { r = (await new AsyncFn('$', '$input', checkCode).call({ helpers: { httpRequest: http } }, n => items(nodes2[n] || []), items((b0 || []).map(() => ({})))))[0].json; }
catch (e) { console.log('check error', e.stack); }
const h = ((r || {}).hot || []).find(x => x.companies.includes('Lumenpass'));
const titles = h ? h.roles.map(x => x.title).sort() : [];
ok(h && h.sweep && h.sweep.via_id == 901 && h.sweep.days === 30, 'Board Check: the company is hot with the sweep data (found via Pipeline 901)');
ok(titles.join('|') === 'AI Marketing Automation Specialist|AI and Automation Engineer', `Board Check keeps the on-track role within 30 days (14 Dec 2026: a UK marketing automation title is mixed again, no longer held by its title) (got: ${titles.join('; ') || 'none'}); software engineer, BI analyst, 40-day-old, Berlin, UK Account Executive (SALES is Gulf only) and admin roles left out`);
ok(/Same-company sweep: 1 companies/.test((r || {}).sweep_summary || '') && /Lumenpass: [12] roles?/.test(r.sweep_summary), 'the (same-company sweep) summary names the company and its roles');
ok(/c\.sweep = sw/.test(read('intake.js')) && /same-company sweep/.test(read('intake.js')), 'Intake researches the sweep company and writes one (same-company sweep) Holds row');
ok(/freshDaysOf\(c\)/.test(read('parse_jobs.js')) && /freshDaysOf\(s\)/.test(read('filter_postings.js')) && /freshDaysOf\(s\)/.test(read('build_detail_requests.js')) && /freshDaysOf\(r\)/.test(read('_helpers.js')), 'the 30-day window holds through Parse Jobs, detail requests, Filter Postings and the final check');
ok(/!s\.sweep &&/.test(read('filter_postings.js')) && /s\.sweep \? Infinity/.test(read('score_gates.js')), 'sweep roles are not held for the active-role limit: the planner chooses, the 2-in-30-days pick rule still applies');
{ // Score Gates' best-of tagging and the Notes line
  const roles_out = [{ role: 'AI and Automation Engineer', tier: 'B', fit_score: 88 }, { role: 'AI Marketing Automation Specialist', tier: 'A', fit_score: 86 }];
  const s = { sweep: { via_id: 901, via_company: 'Lumenpass', days: 30 } };
  const m = read('score_gates.js').match(/if \(s\.sweep\) \{[\s\S]*?\n\}/)[0];
  new Function('s', 'roles_out', m)(s, roles_out);
  ok(roles_out[1].sweep.best && !roles_out[0].sweep.best && roles_out[0].sweep.best_role === 'AI Marketing Automation Specialist' && roles_out[0].sweep.n === 2, 'Score Gates: the best by tier then fit is named; both roles kept');
  const bro = read('build_run_output.js');
  ok(/Same-company sweep: found via \$\{coName\(r\.sweep\.via_company \|\| r\.company\)\} \(\$\{r\.sweep\.via_id\}\)\./.test(bro) && /Best of \$\{r\.sweep\.n\} roles/.test(bro), 'Pipeline Notes: "Same-company sweep: found via <company> (<id>)." plus the best of N');
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
