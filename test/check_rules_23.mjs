// Checks the 6 Dec 2026 fix run (planner requests) outside n8n, on made-up rows: the inbox role match across closed rows,
// the UK sponsor answer for a UK role at a company listed under another market, the top-up wording, and the Dashboard's
// Apify label from Config. Usage: node test/check_rules_23.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-06T02:45:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => '2026-12-06', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
const dollar = n => { if (n === 'Config') return one(C); throw new Error('node not run: ' + n); };
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };

// ---- 3. Inbox: the role the email names decides, closed rows included (made-up company "Bluefinch Card") ----
const IBX = new Function('$', read('_helpers.js') + '\n' + read('_inbox.js') + '\nreturn { ibTable, inboxContext, inboxMatch, inboxPlan, mailKey };')(dollar);
const PH = ['ID', 'Company', 'Role', 'Applied Date', 'Status', 'Outreach Date', 'Next Action', 'Notes'];
const mkPipe = (notes215 = 'Rejected 2026-12-05 (set by planner: email)') => IBX.ibTable({ address: 'Pipeline!A1:H3', values: [PH,
  [215, 'Bluefinch Card', 'BI Analyst', 46340, 'Rejected', 46341, '', notes215],
  [231, 'Bluefinch Card', 'AI Marketing Automation Specialist', 46355, 'Outreach Sent', 46356, '', '']] });
const outr = IBX.ibTable({ address: 'Outreach!A1:C1', values: [['Name', 'Company', 'Email']] });
const targ = IBX.ibTable({ address: 'Target Companies!A1:D2', values: [['Company', 'Website Domain', 'Status', 'Notes'], ['Bluefinch Card', 'bluefinchcard.example', 'Researched', '']] });
const msg = (subject, body, id = 'mail-1') => ({ id, from: { emailAddress: { address: 'recruiter.one@bluefinchcard.teamtailor-mail.com', name: 'Recruiter One' } }, subject, receivedDateTime: '2026-12-04T09:00:00Z', body: { content: body } });
const mBI = msg('Thanks for your application!', 'Hi, thanks for applying for the BI Analyst role at Bluefinch Card. Unfortunately we have decided not to move forward with your application.');
let pipe = mkPipe(), ctx = IBX.inboxContext(pipe, outr, targ);
let m = IBX.inboxMatch(mBI, ctx);
ok(m.type === 'rejection' && m.already && m.pid === '215' && m.why && !m.row, 'inbox: the email naming BI Analyst goes to 215 (already Rejected), not the open 231: ' + (m.why || m.pid));
let plan = IBX.inboxPlan([m], pipe, outr, targ, '2026-12-06', {});
ok(!plan.proposals.length && !plan.cells.length, 'inbox: nothing proposed or written for it');
const mNone = msg('An update on your application', 'Thank you for your interest in Bluefinch Card. Unfortunately we have decided not to move forward with your application.', 'mail-2');
m = IBX.inboxMatch(mNone, ctx);
ok(m.type === 'rejection' && !m.row && /names none of their roles/.test(m.why || ''), 'inbox: a rejection naming no role at a company with two rows is not proposed: ' + m.why);
const mAI = msg('Your application', 'Thanks for applying for the AI Marketing Automation Specialist role at Bluefinch Card. Unfortunately we will not be moving forward.', 'mail-3');
m = IBX.inboxMatch(mAI, ctx);
ok(m.type === 'rejection' && m.pid === '231' && !m.why, 'inbox: an email naming the open role still matches it');
plan = IBX.inboxPlan([m], pipe, outr, targ, '2026-12-06', {});
ok(plan.proposals.length === 1 && plan.proposals[0].pipeline_id === '231', 'inbox: and is proposed once');
// the same email already applied to another row (its key in that row's Notes) is not proposed again
pipe = mkPipe(`Rejected 2026-12-05 (set by planner: email ${IBX.mailKey('mail-3')})`); ctx = IBX.inboxContext(pipe, outr, targ);
m = IBX.inboxMatch(mAI, ctx);
ok(m.pid === '231', 'inbox: (the email matches 231)');
plan = IBX.inboxPlan([m], pipe, outr, targ, '2026-12-06', {});
ok(!plan.proposals.length, 'inbox: an email whose key is already on another row is not proposed again');
// a company with one row keeps the old behaviour (a rejection that names no role matches its one open row)
const pipe1 = IBX.ibTable({ address: 'Pipeline!A1:H2', values: [PH, [300, 'Bluefinch Card', 'Revenue Analyst', 46355, 'Applied', '', '', '']] });
m = IBX.inboxMatch(mNone, IBX.inboxContext(pipe1, outr, targ));
ok(m.pid === '300' && !m.why, 'inbox: one row at the company: a rejection with no role named still matches it');

// ---- 5a. UK sponsor answer for a UK role at a company listed under another market ----
const B = read('build_run_output.js');
const blk = B.slice(B.indexOf('  const tcMarket = new Map();'), B.indexOf("  for (const t of readRows('Read Target Companies')) { spon.set("));
const H = new Function('$', read('_helpers.js') + '\nreturn { normName, normMarket, cellOf };')(dollar);
const mk = (targets, spf) => new Function('readRows', 'normName', 'normMarket', 'cellOf', 'spMarkets', 'SPF', 'spon',
  blk + '\nreturn ukSponsorFor;')(() => targets, H.normName, H.normMarket, H.cellOf, ['UK'], spf, new Map(targets.map(t => [H.normName(t.Company), t['Hires Expats / Sponsors?']])));
const T = [{ Company: 'Altbridge Partners', Market: 'Netherlands', 'Hires Expats / Sponsors?': 'No' }, { Company: 'Kestrel Labs', Market: 'UK', 'Hires Expats / Sponsors?': 'Yes' }];
const SPF = { by_company: { 'altbridge partners': { status: 'Yes', why: 'Altbridge Partners LLP' } } };
const f = mk(T, SPF);
ok(f('Altbridge Partners', 'UK') === 'Yes', 'sponsor: a UK role at a company listed under the Netherlands takes the UK check (Yes), not the IND answer (No)');
ok(f('Altbridge Partners', 'Netherlands') === 'No', 'sponsor: its Netherlands role keeps the row\'s own answer');
ok(f('Kestrel Labs', 'UK') === 'Yes', 'sponsor: a UK company keeps its row\'s answer');
ok(mk(T, null)('Altbridge Partners', 'UK') === '', 'sponsor: no UK check result = no answer (not a pick)');
ok(/sponsor: ukSponsorFor\(cellOf\(r, 'Company'\), cellOf\(r, 'Market'\)\)/.test(B), 'sponsor: the pick rows use ukSponsorFor');
const I = read('intake.js');
ok(/c\.nl_sponsor = nlOf\(c\.company\);/.test(I) && /if \(c\.market === nlMarket && c\.nl_sponsor && c\.nl_sponsor\.status === 'No'/.test(I), 'sponsor: every company gets its IND answer; only a Netherlands target is skipped on it');

// ---- 5d. Top-up wording ----
const tw = B.slice(B.indexOf('  const topupWords = '), B.indexOf('  pick_stats = { candidates:'));
const topupWords = new Function(tw + '\nreturn topupWords;')();
ok(topupWords({ topup_rounds: 0, topup_role_rounds: 2, topup_roles_scored: 9 }) === '2 rounds of waiting job-source roles (9 more roles chosen for scoring)', 'daily picks: role rounds named with the roles they chose: ' + topupWords({ topup_rounds: 0, topup_role_rounds: 2, topup_roles_scored: 9 }));
ok(topupWords({ topup_rounds: 1, topup_role_rounds: 0 }) === '1 top-up round of companies' && /^no top-up round: x$/.test(topupWords({ topup_why: 'x' })), 'daily picks: company rounds and no rounds');
ok(/\$\{rfBestWords\(\)\}/.test(I) && /the best \$\{RF0\.max_scored \|\| 15\} a run are scored/.test(I) && !/the best \$\{RF\.max_scored/.test(I), 'not scored: the wording names Config\'s max_scored (18), not the raised figure');
ok(/rf_extra \? `, \$\{intake\.stats\.rf_extra\} more in today's top-up rounds`/.test(read('role_details_done.js')), 'not scored (details): the same wording');

// ---- 5c. Dashboard Apify label from Config ----
const lab = C.workbook_views.dashboard_runs.blocks.find(b => b.range === 'G46');
ok(lab && lab.cells[0].cfg === 'sources.apify.stop_usd', 'views: G46 reads sources.apify.stop_usd');
const W = read('workbook_views.js');
const cellFn = new Function('CFG', 'x', W.slice(W.indexOf('      if (x && typeof x === \'object\''), W.indexOf('      const [col, tpl] = Array.isArray(x)')) + '\nreturn undefined;');
ok(cellFn(C, lab.cells[0]) === `Apify spend this month ($, stops at ${Number(C.sources.apify.stop_usd).toFixed(2)})` && C.sources.apify.stop_usd === 9, 'views: the label reads ' + cellFn(C, lab.cells[0]));
ok(cellFn({ sources: {} }, lab.cells[0]) === null && /if \(vals\.some\(v => v === null\)\) continue;/.test(W), 'views: a missing Config value leaves the cell alone');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
