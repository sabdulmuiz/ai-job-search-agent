// Checks the 3 Dec 2026 afternoon request outside n8n, on made-up companies and texts: one role posted twice (dupCoKey,
// dupRoleOf: the 214/221 case, two company pages of one employer), the SALES track for the Gulf only (salesTrackHold, pickWhy)
// and the daily list of Shortlisted rows for the planner (shortlistedRows).
// Usage: node test/check_rules_17.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-03T10:00:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => '2026-12-03', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.uk_job_code = { ...C.uk_job_code, enabled: true, new_entrant: true };   // the public copy ships the UK job code check off
C.today = '2026-12-03'; C.started_ms = NOW;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const H = new Function('$', read('_helpers.js') + '\nreturn { dupCoKey, dupRoleOf, dupTextSim, salesTrackHold, pickWhy, shortlistedRows, nameCase, profileFor, noHomeMarket, HOME_RE };')(n => n === 'Config' ? one(C) : one({}));

ok(/^score-v(4[5-9]|[5-9][0-9])$/.test(C.prompt_versions.score), 'config: score-v45');
ok(C.dup_check && C.dup_check.enabled && C.dup_check.days === 14, 'config: dup_check on, 14 days');
ok(JSON.stringify(C.sales_track_markets) === JSON.stringify(['UAE', 'Saudi Arabia', 'Qatar']), 'config: sales_track_markets = UAE, Saudi Arabia, Qatar');

// ---- 1. one role posted twice (modelled on Pipeline 214 / 221: the same posting from the employer's two company pages) ----
ok(H.dupCoKey('Harmonia Records Group UK') === H.dupCoKey('Harmonia Records Group') && H.dupCoKey('Harmonia Records Ltd') === 'harmonia records', 'dupCoKey: place and company words removed (UK, Group, Ltd)');
ok(H.dupCoKey('Harmonia Records') !== H.dupCoKey('Harmonia Studios') && H.dupCoKey('Group') === 'group', 'dupCoKey: different names stay apart; a name of company words only is kept');
const text = 'Harmonia is the place to grow your career in music. ' + Array.from({ length: 60 }, (_, i) => `Responsibility ${i}: build weekly commercial reports for label partner ${i} and streaming revenue dashboards.`).join(' ');
const day = 864e5, t0 = Date.parse('2026-12-03T00:00:00Z');
const first = { id: 214, company: 'Harmonia Records Group UK', title: 'Commercial Analyst', market: 'UK', date_ms: t0, text };
const second = { company: 'Harmonia Records Group', title: 'Commercial Analyst', market: 'UK', date_ms: t0, text };
ok((H.dupRoleOf(second, [first]) || {}).id === 214, 'dupRoleOf: the 214/221 case (company pages "X Group UK" and "X Group", same title and market) is a duplicate of the first row');
ok(!H.dupRoleOf({ ...second, title: 'Senior Commercial Analyst', text: '' }, [first]), 'dupRoleOf: a different title with a different text is not a duplicate');
ok(!H.dupRoleOf({ ...second, market: 'Ireland', text: '' }, [first]), 'dupRoleOf: the same title in another market is not a duplicate');
ok(!H.dupRoleOf({ ...second, date_ms: t0 + 20 * day, text: '' }, [first]), 'dupRoleOf: the same title more than 14 days apart is not a duplicate');
ok((H.dupRoleOf({ company: 'Harmonia Music Ltd', title: 'Analyst, Commercial', market: 'UK', date_ms: t0, text: text + ' Apply now.' }, [first]) || {}).id === 214, 'dupRoleOf: near-identical job texts are a duplicate whatever the names');
ok(H.dupTextSim(text, 'Short text.') === 0 && H.dupTextSim(text, text) === 1, 'dupTextSim: a short text never matches; the same text is 1');
ok(/dupRoleOf\(me, seen\)/.test(read('build_run_output.js')) && /Duplicate of \$\{dup\.id\}/.test(read('build_run_output.js')), 'Build Run Output holds the second row "Duplicate of <id>" (final check)');
ok(/pipeRolesByKey\.get\(dupCoKey\(d\.company\)\)/.test(read('intake.js')), 'Intake: a source role whose company page differs only by place words is "same role in Pipeline"');

// ---- 2. SALES track for the Gulf only ----
ok(H.salesTrackHold('SALES', 'UK') === 'SALES track: Gulf only.' && H.salesTrackHold('SALES', 'Ireland') && H.salesTrackHold('SALES', 'Netherlands') && H.salesTrackHold('SALES', 'Remote') && H.salesTrackHold('SALES', 'Pakistan'),
  'salesTrackHold: SALES in the UK, Ireland, the Netherlands, Remote and Pakistan is held');
ok(!H.salesTrackHold('SALES', 'UAE') && !H.salesTrackHold('SALES', 'Saudi Arabia') && !H.salesTrackHold('SALES', 'Qatar') && !H.salesTrackHold('GTM', 'UK'), 'salesTrackHold: SALES in UAE, Saudi Arabia and Qatar, and any other track anywhere, is kept');
const pr = o => ({ status: 'Shortlisted', applied: '', tier: 'A', fit: 92, market: 'UK', sponsor: 'yes', track: 'SALES', company: 'Brightwave', role: 'Account Executive', notes: '', posted: 46358, ...o });
ok(H.pickWhy(pr({}), 46359) === 'sales outside gulf' && H.pickWhy(pr({ market: 'UAE' }), 46359) === '' && H.pickWhy(pr({ track: 'GTM', role: 'RevOps Analyst', uk_level: 'Likely RQF 6', uk_check: 'two checks 2026-12-12: 2431 / 2431 (two checks agree)', uk_code: '2431', uk_lane: 'Professional' }), 46359) === '', 'pickWhy: a UK SALES row is never a pick; a UAE SALES row and a UK GTM row can be');
ok(/salesTrackHold\(track, job_market, p\.title\)/.test(read('filter_postings.js')) && /salesTrackHold\(track, market, d\.title\)/.test(read('intake.js')), 'Filter Postings and Intake (role-first) hold SALES outside the Gulf');

// ---- 4. Shortlisted rows for the planner ----
const rows = [
  { ID: 214, Company: 'Harmonia Records Group UK', Role: 'Commercial Analyst', Market: 'UK', Status: 'Shortlisted', 'Job Link': 'https://www.linkedin.com/jobs/view/4400000001/', 'Apply Link': 'https://www.linkedin.com/jobs/view/4400000001/', 'LinkedIn URL': 'https://www.linkedin.com/jobs/view/4400000001/', 'Posted Date': 46357, 'Next Action': 'APPLY TODAY (8): Apply' },
  { ID: 215, Company: 'Brightwave', Role: 'Business Analyst', Market: 'Ireland', Status: 'Shortlisted', 'Job Link': 'https://boards.greenhouse.io/brightwave/jobs/123', 'Apply Link': '', 'LinkedIn URL': '', 'Posted Date': '', 'Next Action': 'Apply' },
  { ID: 216, Company: 'Closedco', Role: 'Analyst', Market: 'UK', Status: 'Expired', 'Job Link': 'https://example.com/j/1' },
  { ID: 217, Company: 'Gone Today', Role: 'Analyst', Market: 'UK', Status: 'Shortlisted', 'Job Link': 'https://example.com/j/2' }];
const sl = H.shortlistedRows(rows, new Set(['217']));
ok(sl.length === 2 && sl[0].id === 214 && sl[1].id === 215, 'shortlistedRows: Shortlisted rows only, rows the run closes left out, by ID');
ok(sl[0].has_company_link === false && sl[0].linkedin_link === 'https://www.linkedin.com/jobs/view/4400000001/' && sl[0].posted === '2026-12-01' && sl[0].pick === 8, 'shortlistedRows: a LinkedIn-only row: has_company_link false, its LinkedIn link, posted date, pick rank');
ok(sl[1].has_company_link === true && sl[1].linkedin_link === '' && sl[1].posted === '' && sl[1].market === 'Ireland', 'shortlistedRows: a board row has a company link');
ok(['id', 'company', 'role', 'market', 'job_link', 'linkedin_link', 'apply_link', 'posted', 'has_company_link'].every(k => k in sl[0]), 'shortlistedRows: every field the planner asked for');
ok(/shortlisted_\$\{CFG\.today\}\.json/.test(read('picks_file.js')), 'Picks File writes shortlisted_<date>.json in files_dir');

// ---- 5. drafts: first names capitalised; UK, Ireland and Netherlands drafts never name the home city ----
ok(H.nameCase('jordan avery') === 'Jordan Avery' && H.nameCase("sean o'neill") === "Sean O'Neill" && H.nameCase('anna van der berg') === 'Anna van der Berg', 'nameCase: a lower-case name is capitalised (hyphen, apostrophe; particles stay lower case)');
ok(H.nameCase('DeShawn McKay') === 'DeShawn McKay' && H.nameCase('') === '', 'nameCase: a name with any capital is left as written');
C.profile = ['MSc Business Analytics, Example University.', 'Based in Lahore; open to relocating to the UAE or Saudi Arabia, or working remotely. Available to start immediately.'].join('\n');
C.drafts_home_words = ['lahore', 'pakistan'];
const H2 = new Function('$', read('_helpers.js') + '\nreturn { profileFor, HOME_RE };')(n => n === 'Config' ? one(C) : one({}));
ok(!/lahore|remote/i.test(H2.profileFor('UK')) && /Available to start immediately\./.test(H2.profileFor('UK')) && !/lahore/i.test(H2.profileFor('Ireland')) && !/lahore/i.test(H2.profileFor('Netherlands')), 'profileFor: UK, Ireland and Netherlands drafts get no home city and no remote-from-home line');
ok(/Based in Lahore; open to working remotely\./.test(H2.profileFor('Qatar')) && /relocating to the UAE/.test(H2.profileFor('UAE')), 'profileFor: other markets keep the home line as before');
ok(H2.HOME_RE.test('I am available to start immediately and can work remotely from Lahore.') && H2.HOME_RE.test('I can work remotely.') && !H2.HOME_RE.test('At Example Corp I delivered 10+ forecasts.'), 'HOME_RE: catches the home city and remote-from-home sentences only');
ok(H.noHomeMarket('UK') && H.noHomeMarket('Ireland') && H.noHomeMarket('Netherlands') && !H.noHomeMarket('UAE'), 'drafts_no_home_markets: UK, Ireland, Netherlands');
const pd = read('parse_draft.js');
ok(/noHomeMarket\(p\.market\) && HOME_RE\.test\(c\)/.test(pd) && /capGreet\(note\)/.test(pd) && /'Name': nameCase\(p\.contact_name\)/.test(pd) && /nameCase\(p\.contact_name\)\.split/.test(read('build_draft_prompt.js')),
  'Parse Draft removes a home-city sentence in UK/IE/NL drafts, capitalises the greeting and the Name cell; the prompt uses the capitalised first name');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
