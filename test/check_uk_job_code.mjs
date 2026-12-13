// UK job code check (12 Dec 2026, score-v50): title classes (layer 1), the two model checks' answers (layers 2 and 3), labels,
// the pay rules, lanes and caps, the Notes line, the five Pipeline columns, the picks' rule, the wiring and the official data files.
// Runs outside n8n on the Code-node sources. Fictional postings only.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { packGate, plannerPasses } from '../tools/pack_gate.mjs';
import { rowsToCheck, ownRow, recheckDecision, backupEntry, restoreWrites, renumberMarks, groupOf } from '../tools/uk_recheck_lib.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const R = f => fs.readFileSync(path.join(root, 'src/nodes', f), 'utf8');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const NOW = Date.parse('2026-12-12T02:43:00Z');
const $now = { toFormat: () => '2026-12-12', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', R('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.today = '2026-12-12';
C.uk_job_code = { ...C.uk_job_code, enabled: true, new_entrant: true };   // the public copy ships it off
const uksoc = R('_uksoc.js').split('\n').filter(l => l.startsWith('const UKSOC')).join('\n');
const NAMES = ['ukTitleClass', 'ukHardHold', 'excludedTitle', 'titleTrack', 'ukCode', 'ukMinPay', 'ukBasePay', 'ukPayCheck', 'ukGate', 'ukNotesLine', 'ukColumns',
  'ukPickWhy', 'ukArrange', 'ukLaneOf', 'ukAnswer', 'ukPromptBlock', 'ukCodeWithdrawn', 'salesTrackHold', 'pickWhy', 'ukTslCode', 'ukLowIndex', 'ukMastersAsked', 'ukFillOf', 'ukJson', 'ukMarket', 'ukCodeTitle', 'ukGBP', 'pickBase', 'pickMark', 'ukQuoteOk', 'liftUkSoc', 'ukSeniorHold', 'ukSeniorKept', 'seniorFillOf'];
const H = new Function('CFG', uksoc + '\n' + R('_helpers.js').split('\n').filter(l => !/^\/\/@/.test(l) && !/^const CFG\b/.test(l)).join('\n') + `\nreturn { ${NAMES.join(', ')} };`)(C);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

// ---- official data: the codes the rules use ----
ok(H.ukCode('2431') && H.ukMinPay('2431') === 35100 && H.ukMinPay('2133') === 38400 && H.ukMinPay('3556') === 38600 && H.ukMinPay('3544') === 33400,
  'official data: new-entrant minimums 2431 £35,100, 2133 £38,400, 3556 £38,600; 3544 at the £33,400 floor');
ok(H.ukTslCode('3544') && H.ukTslCode('3133') && !H.ukTslCode('3549') && !H.ukTslCode('2431'), 'Temporary Shortage List lane: 3544 and 3133 only');
ok(!H.ukCode('9999') && H.ukCode('3549') && (H.ukCode('3549').level || '') !== 'rqf6', 'an unknown code is not in the list; 3549 is RQF 3-5');

// ---- layer 1: title classes ----
const cls = t => H.ukTitleClass(t).cls;
ok(['GTM Engineer', 'AI Automation Engineer', 'Forward Deployed Engineer'].every(t => cls(t) === 'core'), 'layer 1: GTM, AI automation and forward deployed engineers are the core lane');
ok(cls('Automation Engineer (PLC)') !== 'core', 'layer 1: an industrial automation engineer is not the core lane');
ok(['Sales Development Representative', 'Business Development Executive', 'Marketing Executive', 'Sales Solutions Engineer'].every(t => cls(t) === 'hard_hold'), 'layer 1: SDR, BDE, marketing executive and sales solutions engineer titles are held by title');
ok(cls('Business Analyst') === 'rqf6' && cls('Account Manager') === 'rqf6' && H.ukTitleClass('Account Manager').lane === 'sales', 'layer 1: business analyst RQF 6; account manager the sales lane');
ok(cls('Data Analyst') === 'tsl', 'layer 1: data analyst is the shortage list lane (3544)');
ok(!H.excludedTitle('gtm engineer', 'UK') && H.titleTrack('GTM Engineer', Object.keys(C.tracks), '', 'UK') === 'GTM', 'a core lane title is GTM in the UK');
ok(!H.excludedTitle('credit risk analyst', 'UK') && !!H.excludedTitle('credit risk analyst', 'UAE'), 'the finance lane title is kept in the UK only');
ok(!!H.ukHardHold('Marketing Executive', 'UK') && !H.ukHardHold('Marketing Executive', 'UAE'), 'a held title holds only in the UK');
ok(!H.salesTrackHold('SALES', 'UK', 'Account Manager') && !!H.salesTrackHold('SALES', 'UK', 'Account Executive'), 'UK Account Manager goes to the sales checker; UK Account Executive stays Gulf only');

// ---- layer 2 answers ----
const JD = 'You will design and build automated workflows in n8n and Python that connect our CRM, billing and product data, and write integrations against REST APIs. Salary £45,000 - £52,000 base.';
const a = H.ukAnswer({ soc_code: '2134', soc_second: '2133', soc_confidence: 0.9, soc_evidence: 'design and build automated workflows in n8n and Python', soc_share: 80 }, JD, 2);
ok(a.valid && a.code === '2134', 'layer 2: a code from the list with a quote copied from the posting is used');
ok(!H.ukAnswer({ soc_code: '2134', soc_second: '2133', soc_confidence: 0.9, soc_evidence: 'leads a team of twelve engineers across Europe', soc_share: 80 }, JD, 2).valid, 'layer 2: a quote not in the posting makes the answer unusable');
ok(!H.ukAnswer({ soc_code: '1234', soc_second: '2133', soc_confidence: 0.9, soc_evidence: 'design and build automated workflows in n8n and Python', soc_share: 80 }, JD, 2).valid, 'layer 2: a code not in the official list makes the answer unusable');
const blk = H.ukPromptBlock([{ job_id: 'r1', title: 'GTM Engineer', job_market: 'UK' }, { job_id: 'r2', title: 'Marketing Executive', job_market: 'UK' }, { job_id: 'r3', title: 'Data Analyst', job_market: 'UAE' }]);
ok(blk.ids.join() === 'r1' && /UK OCCUPATION CODE \(only for job_ids r1\)/.test(blk.text) && /soc_evidence/.test(blk.text), 'the scoring prompt asks for the code only for UK roles that are not held by title');

// ---- labels, holds and pay ----
const post = (title, desc, salary = '', extra = {}) => ({ title, description: desc, salary, location: 'London, United Kingdom', ...extra });
const m2 = (code, second, conf, quote, share = 80) => ({ soc_code: code, soc_second: second, soc_confidence: conf, soc_evidence: quote, soc_share: share });
const l3 = (code, conf, quote) => ({ code, confidence: conf, quote });
const Q = 'design and build automated workflows in n8n and Python';
let g = H.ukGate(post('GTM Engineer', JD), m2('2134', '2133', 0.9, Q), 88, l3('2134', 0.85, Q));
ok(!g.hold && g.uk.label === 'rqf6' && g.uk.lane === 'Core' && g.uk.min_pay === H.ukMinPay('2134') && /meets/.test(g.uk.pay_note), 'two checks agree on 2134: Likely RQF 6, core lane, pay meets the minimum');
const line = H.ukNotesLine(g.uk, '2026-12-12');
ok(/^UK job code \(likely\): 2134 [^,]+, RQF 6\+\. Likely RQF 6: two checks agree \('design and build automated workflows in n8n and Python'\)\. New-entrant minimum £[\d,]+ base/.test(line) && /\(tables of [^)]+, checked 12 Dec\)$/.test(line),
  'Notes line: code, title, level, the two checks, the quote, the minimum and the tables\' date');
const cols = H.ukColumns(g.uk);
ok(cols['UK Job Code'] === '2134' && cols['UK Skill Level'] === 'Likely RQF 6' && cols['UK Lane'] === 'Core' && cols['UK Min Base Pay'] === H.ukMinPay('2134') && /^two checks 2026-12-12: 2134 \/ 2134/.test(cols['UK Code Check']) && /London/.test(cols['UK Code Check']),
  'the five Pipeline columns');
g = H.ukGate(post('GTM Engineer', JD), m2('2134', '2133', 0.9, Q), 88, null);
ok(g.uk.label === 'pending' && !g.hold, 'fit 80+ with only the first check: pending (the second check runs), not held');
g = H.ukGate(post('GTM Engineer', JD), m2('2134', '2133', 0.9, Q), 88, { skipped: 'Gemini allowance used' });
ok(g.uk.label === 'rqf6' && !g.uk.not_pick && !g.hold && /second check not run/.test(g.uk.why), '14 Dec: the second check could not run and the first clears: pass, "second check not run"');
g = H.ukGate(post('GTM Engineer', JD), m2('2134', '2133', 0.9, Q), 88, l3('3549', 0.8, Q));
ok(g.uk.label === 'rqf6' && !g.hold && g.uk.one_check && /passes on one check \(the other gave 3549 /.test(H.ukColumns(g.uk)['UK Code Check']), '14 Dec: 2134 then 3549: pass on one check, named in UK Code Check');
ok(!H.ukGate(post('GTM Engineer', JD, '', { pinned: true }), m2('3549', '2133', 0.9, Q), 88, l3('3549', 0.8, Q)).hold, 'your own Job Link is never held by the check');
const OPS = 'You will keep CRM records accurate, process deal desk requests and prepare weekly pipeline reports for sales managers.';
g = H.ukGate(post('Revenue Operations Analyst', OPS), m2('3549', '2431', 0.8, 'keep CRM records accurate, process deal desk requests'), 70, null);
ok(g.uk.label === 'pending' && !g.hold, '14 Dec: a first check that does not clear sends the role to the second check whatever its fit');
g = H.ukGate(post('Revenue Operations Analyst', OPS), m2('3549', '2431', 0.8, 'keep CRM records accurate, process deal desk requests'), 85, l3('3549', 0.8, 'keep CRM records accurate'));
ok(g.uk.label === 'rqf3_5' && /^UK: likely a medium-skilled occupation \(SOC 3549 [^,]+, RQF 3-5\)/.test(g.hold), 'duties of 3549 in both checks: held as likely medium-skilled');
g = H.ukGate(post('Marketing Executive', OPS), {}, 85, null);
ok(g.uk.label === 'rqf3_5' && /RQF 3-5/.test(g.hold), 'a held title needs no model answer');
const DA = 'You will build dashboards in Power BI and SQL for the commercial team.';
g = H.ukGate(post('Data Analyst', DA, '£36,000'), m2('3544', '2433', 0.85, 'build dashboards in Power BI and SQL'), 86, l3('3544', 0.8, 'build dashboards in Power BI and SQL'));
ok(g.uk.label === 'tsl' && g.uk.lane === 'Shortage list' && /Temporary Shortage List lane/.test(H.ukNotesLine(g.uk, '2026-12-12')), 'both checks 3544: the shortage list lane with its note');

// pay (3e): base only
const BA = 'You will analyse customer and revenue data, write requirements and present findings to leadership.';
const baq = 'analyse customer and revenue data, write requirements';
const ba = (sal, txt = BA) => H.ukGate(post('Business Analyst', txt, sal), m2('2431', '2433', 0.9, baq), 88, l3('2431', 0.85, baq));
ok(/^UK: stated base pay £30,000 is under the Skilled Worker minimum \(£33,400\)/.test(ba('£28,000 - £30,000').hold), 'pay: a stated base under £33,400 is held');
g = ba('£33,500 - £34,000');
ok(!g.hold && g.uk.not_pick && /under the new-entrant minimum £35,100 for SOC 2431/.test(g.uk.pay_note), 'pay: under the code minimum (not 3556): kept, not a pick, with a note');
g = ba('£32,000 - £40,000');
ok(!g.hold && !g.uk.not_pick && /sponsorable only if the base offer is at least £35,100/.test(g.uk.pay_note), 'pay: a range across the minimum: "sponsorable only if the base offer is at least £Y"');
g = ba('');
ok(/base pay not stated: needs at least £35,100/.test(g.uk.pay_note), 'pay: not stated: "base pay not stated: needs at least £Y"');
const p2 = H.ukBasePay('', 'Base salary £40k plus OTE £70k');
ok(p2.stated && p2.top === 40000 && H.ukBasePay('', 'OTE £60,000').ote_only, 'pay: OTE and commission are not base pay');
const AM = 'You will manage a portfolio of existing accounts with a revenue target, build each account plan and forecast, and agree pricing with senior stakeholders.';
g = H.ukGate(post('Account Manager', AM, '£32,000 base, £50,000 OTE'), m2('3556', '2431', 0.9, 'manage a portfolio of existing accounts'), 88, l3('3556', 0.85, 'manage a portfolio of existing accounts'));
ok(/^UK: stated base pay £32,000 is under the Skilled Worker minimum/.test(g.hold), 'sales: a 3556 role with base under £33,400 is held (OTE ignored)');
g = H.ukGate(post('Account Manager', AM, '£35,000 base'), m2('3556', '2431', 0.9, 'manage a portfolio of existing accounts'), 88, l3('3556', 0.85, 'manage a portfolio of existing accounts'));
ok(/^UK: base pay £35,000 is under the new-entrant minimum £38,600 for SOC 3556/.test(g.hold), 'sales: a 3556 base under its own minimum is held');
g = H.ukGate(post('Account Manager', AM, '£40,000 base'), m2('3556', '2431', 0.9, 'manage a portfolio of existing accounts'), 88, l3('3556', 0.85, 'manage a portfolio of existing accounts'));
ok(g.uk.lane === 'Sales' && /Migration Advisory Committee's July 2026 report/.test(H.ukNotesLine(g.uk, '2026-12-12')), 'sales: 3556 in the sales lane, with the MAC line');

// ---- section 5's list ----
const TITLES = { core: ['GTM Engineer', 'AI Automation Engineer', 'Forward Deployed Engineer', 'Solutions Engineer'],
  hard_hold: ['Account Executive', 'Business Development Executive', 'Business Development Representative', 'SDR', 'BDR', 'Sales Executive', 'Graduate Sales Consultant', 'Customer Success Manager', 'Business Systems Analyst'],
  tsl: ['Data Analyst', 'Junior Data Analyst'],
  mixed: ['Revenue Operations Associate', 'Sales Operations Analyst', 'Business Operations Analyst', 'Product Operations Analyst', 'Monetization Strategy & Operations Associate', 'Chief Wombat Wrangler', 'Marketing Automation Specialist', 'Market Intelligence Analyst'],
  rqf6: ['Business Analyst (m/f/d)', 'Technical Business Analyst', 'Commercial Analyst', 'Pricing Analyst', 'Marketing Analyst', 'Strategy Consultant (m/f/d)', 'Associate Consultant', 'Associate Product Manager', 'Key Account Manager', 'Business Development Manager', 'Account Manager', 'Credit Risk Analyst'] };
const wrong = Object.entries(TITLES).flatMap(([c, ts]) => ts.filter(t => cls(t) !== c).map(t => `${t}: ${cls(t)} not ${c}`));
ok(!wrong.length && H.ukTitleClass('Account Executive').codes[0] === '3552' && H.ukTitleClass('Credit Risk Analyst').codes[0] === '2422', `section 5 title list: every class as listed (${wrong.join('; ') || 'all 35'})`);
const BAQ = 'analyse customer and revenue data, write requirements';
const lab = (title, a2, a3, sal = '£45,000', fit = 88, txt = BA) => H.ukGate(post(title, txt, sal), a2, fit, a3);
ok(lab('Business Analyst', m2('2431', '2433', 0.8, BAQ), l3('2431', 0.8, BAQ)).uk.label === 'rqf6', 'labels: both layers 2431 at 0.8: Likely RQF 6');
// pass when one check clears the bar; held only when both checks give valid RQF 3-5 answers
const L = (...x) => lab(...x).uk;
let u = L('Business Analyst', m2('2431', '2433', 0.8, BAQ), l3('3549', 0.8, BAQ));
ok(u.label === 'rqf6' && u.one_check && /passes on one check \(the other gave 3549/.test(u.why), 'A1: 2431 + 3549: pass on one check');
ok(L('Sales Operations Analyst', m2('2431', '2433', 0.7, BAQ), l3('2431', 0.85, BAQ)).label === 'rqf6', 'A1: a mixed title at 0.7 + 2431: pass');
u = L('Business Analyst', m2('2431', '3544', 0.7, BAQ), l3('2431', 0.85, BAQ));
ok(u.label === 'rqf6' && /runner-up 3544|first check confidence 0.7/.test(u.why), 'A1: 2431 with runner-up 3544 at 0.7: pass (named in the note)');
u = L('Business Analyst', m2('3544', '2433', 0.8, BAQ), l3('2133', 0.9, BAQ));
ok(u.label === 'rqf6' && u.min_pay === 38400 && u.code === '2133' && u.codes.join() === '2133,3544' && /3544/.test(H.ukNotesLine(u, '2026-12-14')) && /shortage-list reading \(3544/.test(H.ukNotesLine(u, '2026-12-14')),
  'A1: 3544 + 2133: Likely RQF 6, minimum £38,400, both codes and the shortage-list sentence in the note');
ok(L('Business Analyst', m2('3544', '2433', 0.8, BAQ), l3('3544', 0.8, BAQ)).label === 'tsl', 'A1: 3544 + 3544: Shortage list lane');
u = L('Business Analyst', m2('4151', '2433', 0.8, BAQ), l3('3133', 0.8, BAQ));
ok(u.label === 'tsl' && u.lane === 'Shortage list' && u.one_check, 'A1: 4151 + 3133: pass on one check, shortage list');
u = lab('Business Analyst', m2('4151', '2433', 0.8, BAQ), l3('3549', 0.8, BAQ));
ok(u.uk.label === 'rqf3_5' && !!u.hold, 'A1: 4151 + 3549: held');
ok(L('Business Analyst', m2('2431', '2433', 0.9, 'runs the company picnic every summer'), l3('2431', 0.9, 'runs the company picnic every summer')).label === 'borderline', 'A1: no valid answer from either check: Borderline');
ok(L('Business Analyst', {}, {}).label === 'borderline', 'A1: no answer from either check: Borderline');
ok(L('Business Analyst', m2('3549', '2433', 0.9, BAQ), { skipped: 'Gemini allowance used' }).label === 'borderline', 'A1: first 3549 and the second check not run: Borderline');
u = L('Business Analyst', m2('2431', '2433', 0.9, BAQ), { skipped: 'Gemini allowance used' });
ok(u.label === 'rqf6' && /second check not run/.test(u.why) && H.ukPickWhy({ uk_level: 'Likely RQF 6', uk_check: H.ukColumns(u)['UK Code Check'], uk_code: '2431' }) === '', 'A1: first 2431 and the second not run: pass with "second check not run"');
ok(L('Business Analyst', m2('2431', '2433', 0.9, 'runs the company picnic every summer'), l3('2431', 0.9, BAQ)).label === 'rqf6', 'A1: an unusable first answer and a clearing second: pass on one check');
const COLD = 'You will make cold calls to new prospects and book meetings for the account executives, qualify leads and log activity.';
g = lab('Business Development Manager', m2('3552', '3556', 0.85, 'make cold calls to new prospects and book meetings'), l3('3552', 0.8, 'make cold calls to new prospects'), '£40,000', 88, COLD);
ok(!!g.hold && g.uk.label === 'rqf3_5', 'sales checker: a BDM whose duties are cold calls and booked meetings (3552) is held');
const AQ = 'manage a portfolio of existing accounts';
const AM2 = 'You will manage a portfolio of existing accounts with a revenue target and build each account plan and forecast.';
const AM1 = 'You will manage a portfolio of existing accounts with a revenue target and answer customer questions.';
u = L('Key Account Manager', m2('3556', '3552', 0.7, AQ), l3('3556', 0.7, AQ), '£45,000 base', 88, AM2);
ok(u.label === 'rqf6' && u.lane === 'Sales', 'A1.5: 3556 + 3556 with two account duties and runner-up 3552 at 0.7: pass');
u = lab('Key Account Manager', m2('3556', '3552', 0.9, AQ), l3('3556', 0.9, AQ), '£45,000 base', 88, AM1);
ok(u.uk.label === 'borderline' && /1 of 2/.test(u.uk.why), 'A1.5: 3556 + 3556 with one account duty: Borderline');
u = L('Key Account Manager', m2('3556', '3552', 0.9, AQ), l3('2133', 0.9, AQ), '£45,000 base', 88, AM1);
ok(u.label === 'rqf6' && u.code === '2133' && u.one_check, 'A1.5: 3556 failing the duties test + 2133: pass on one check');
ok(/^UK: stated base pay £32,000/.test(lab('Account Manager', m2('3556', '2431', 0.9, AQ), l3('3556', 0.85, AQ), '£32,000 base', 88, AM2).hold), 'A1.5: Account Manager with a £32,000 base: held on pay');
g = lab('Key Account Manager', m2('3556', '2431', 0.9, 'manage a portfolio of existing accounts'), l3('3556', 0.85, 'manage a portfolio of existing accounts'), '£45,000 base', 88, AM);
ok(!g.hold && g.uk.label === 'rqf6' && g.uk.lane === 'Sales', 'sales checker: Key Account Manager with base £45,000: Likely RQF 6, sales lane');
ok(/^UK: stated base pay £32,000/.test(lab('Account Manager', m2('3556', '2431', 0.9, 'manage a portfolio of existing accounts'), l3('3556', 0.85, 'manage a portfolio of existing accounts'), '£32,000 base, £60,000 OTE', 88, AM).hold), 'sales checker: "£32,000 base, £60,000 OTE" is held on base pay');
ok(/base pay not stated \(only OTE £60,000\): needs at least £38,600/.test(lab('Account Manager', m2('3556', '2431', 0.9, 'manage a portfolio of existing accounts'), l3('3556', 0.85, 'manage a portfolio of existing accounts'), '£60k OTE', 88, AM).uk.pay_note),
  'sales checker: only "£60k OTE": the "base pay not stated" note');
ok(!!H.ukGate(post('Account Executive', AM), {}, 88, null).hold && !H.excludedTitle('account executive', 'UAE') && !H.salesTrackHold('SALES', 'UAE', 'Account Executive') && !H.ukMarket('UAE'),
  'Account Executive: held in the UK without a model answer; in the UAE it passes as before');
g = lab('Senior Solutions Architect', m2('2133', '2134', 0.9, BAQ), l3('2133', 0.9, BAQ), '£30,000 - £36,000');
ok(!g.hold && g.uk.not_pick && /under the new-entrant minimum £38,400 for SOC 2133/.test(g.uk.pay_note), 'pay: 2133 with a £36,000 top: not a pick');
g = lab('Business Analyst', m2('2431', '2433', 0.9, BAQ), l3('2431', 0.85, BAQ), '£34,000 - £40,000');
ok(/sponsorable only if the base offer is at least £35,100/.test(g.uk.pay_note), 'pay: £34,000 to £40,000 on 2431: the "at least £35,100" note');
const REP = 'You will run weekly reports from the CRM and build dashboards in Power BI and SQL for the sales team.';
g = H.ukGate(post('GTM Engineer', REP), m2('3544', '2433', 0.85, 'build dashboards in Power BI and SQL'), 88, l3('3544', 0.85, 'build dashboards in Power BI and SQL'));
ok(g.uk.lane !== 'Core', 'core lane: a GTM Engineer whose duties are running reports (3544) is not the core lane');
ok(/automation \(not GTM\)/.test(H.excludedTitle('automation engineer (plc and plant)', 'UK')) && H.ukTitleClass('Automation Engineer (PLC and plant)').cls !== 'core', 'core lane: an automation engineer about PLCs and plant is held as off-track (automation, not GTM)');
ok(!(C.followups && (C.followups.open_statuses || []).includes('Withdrawn')) && (C.closed_statuses || []).includes('Withdrawn'), 'a withdrawn row is closed: its sent note gets no follow-up');

// ---- picks ----
const row = (id, lane, extra = {}) => ({ id, market: 'UK', uk_level: lane === 'Shortage list' ? 'Shortage list lane' : 'Likely RQF 6', uk_lane: lane, uk_check: 'two checks 2026-12-12: x / x' + (extra.london ? '; London' : '') + (extra.masters ? "; master's asked" : ''), uk_code: '2431', ...extra });
ok(H.ukPickWhy({ uk_level: 'Borderline' }) === 'uk borderline' && H.ukPickWhy({ uk_level: 'Likely RQF 3-5' }) === 'uk job code' && H.ukPickWhy({ uk_level: '' }) === 'uk job code', 'picks: Borderline, RQF 3-5 and no label are never picks');
ok(H.ukPickWhy({ uk_level: 'Likely RQF 6', uk_check: 'first check 2026-12-14: 2431; second check not run', uk_code: '2431' }) === '', '14 Dec: a Likely RQF 6 row with the second check not run is a pick');
ok(H.ukJson({ 'UK Skill Level': 'Likely RQF 6', 'UK Code Check': 'two checks 2026-12-14: 2431 / 3543; passes on one check (the other gave 3543 Project support officers, RQF 3-5)' }).uk_one_check === true, 'A1.1: uk_one_check in the files for the tasks');
ok(H.ukPickWhy({ uk_level: 'Likely RQF 6', uk_check: 'two checks 2026-12-12: 2431 / 2431', uk_code: '2431', salary: '£34,000' }) === 'uk pay', 'picks: stated pay under the code minimum is not a pick');
ok(H.ukPickWhy(row(1, 'Professional')) === '', 'picks: two checks, Likely RQF 6, pay fine: a pick');
const list = [row('s1', 'Sales'), row('t1', 'Shortage list'), { id: 'x', market: 'UAE' }, row('p1', 'Professional'), row('c1', 'Core'), row('c2', 'Core', { london: 1 }),
  row('f1', 'Finance'), row('f2', 'Finance'), row('f3', 'Finance'), row('s2', 'Sales'), row('s3', 'Sales'), row('p2', 'Professional', { masters: 1 })];
const arr = H.ukArrange(list).map(r => r.id);
ok(arr.join() === 'c2,c1,x,p2,p1,f1,f2,t1,s1,s2', 'lanes: core (London first), then professional and finance (master\'s first; finance at most 2), shortage list, sales last (at most 2); other markets keep their places');
ok(H.ukArrange(list, { Sales: 2 }).every(r => r.uk_lane !== 'Sales'), 'lanes: caps count picks already made in the day');
ok(H.ukCodeWithdrawn('Withdrawn 12 Dec: UK job code, likely SOC 3549 Business associate professionals n.e.c., RQF 3-5: not sponsorable for a new applicant') && !H.ukCodeWithdrawn('Withdrawn 3 Dec (set by you)'),
  'a row withdrawn by the re-check is recognised (its company is not skipped for it)');
const fill = H.ukFillOf({ Market: 'UK', 'UK Skill Level': 'Borderline', Notes: '' });
ok(fill.fill_ok === false && /UK job code/.test(fill.not_pick), 'shortlisted.json: a Borderline UK row is not a fill');

// ---- section 4: rows already in the tracker ----
const PR = (id, title, status, extra = {}) => ({ ID: id, Company: 'Fictional Co', Role: title, Market: 'UK', Status: status, 'Run ID': 'r1', 'Found By': 'Company board', Notes: '', 'Next Action': '', ...extra });
const rows4 = [PR(1, 'Marketing Executive', 'Shortlisted'), PR(2, 'Marketing Executive', 'Applied'), PR(3, 'Business Analyst', 'Shortlisted'), { ...PR(4, 'Business Analyst', 'Shortlisted'), Market: 'UAE' },
  PR(5, 'Marketing Executive', 'Shortlisted', { 'Found By': 'Your Job Link' })];
ok(rowsToCheck(rows4, H.ukMarket).map(r => r.ID).join() === '1,3,5', 're-check: UK Shortlisted rows only (Applied and other markets untouched)');
let d4 = recheckDecision(H, { title: 'Marketing Executive', text: OPS });
ok(d4.action === 'withdraw' && /^UK job code, likely SOC 3554 [^,]+, RQF 3-5: not sponsorable for a new applicant$/.test(d4.note), 're-check: a hard_hold title is withdrawn with its note');
ok(recheckDecision(H, { title: 'Marketing Executive', text: OPS, own: ownRow(rows4[4]) }).action === 'ask' && ownRow({ 'Run ID': '' }) && !ownRow(rows4[0]), 're-check: a row the user added by hand is kept and listed for them to decide');
d4 = recheckDecision(H, { title: 'Business Analyst', text: BA, l2: m2('2431', '2433', 0.9, BAQ), l3: l3('2431', 0.9, 'runs the company picnic every summer') });
ok(d4.action === 'keep' && d4.uk.one_check, 're-check: 2431 and an unusable second answer: kept on one check');
d4 = recheckDecision(H, { title: 'Business Analyst', text: BA, l2: m2('3549', '2433', 0.9, BAQ), l3: null });
ok(d4.action === 'borderline' && groupOf(d4) === 'Borderline: your call (not counted)', 're-check: a Borderline row stays Shortlisted (no mark)');
d4 = recheckDecision(H, { title: 'Revenue Operations Analyst', text: OPS, l2: m2('3549', '2431', 0.8, 'keep CRM records accurate, process deal desk requests'), l3: l3('3549', 0.8, 'keep CRM records accurate') });
ok(d4.action === 'withdraw', 're-check: both layers RQF 3-5: withdrawn');
ok(recheckDecision(H, { title: 'Revenue Operations Analyst', text: OPS, l2: null, l3: null }).action === 'unchecked', 're-check: neither check run yet: nothing done, said so');
ok(cls('Marketing Automation Specialist') === 'mixed' && cls('Market Intelligence Analyst') === 'mixed' && cls('Marketing Executive') === 'hard_hold', 'A1.6: marketing automation and market intelligence analyst titles are mixed; marketing executive stays held');
ok(recheckDecision(H, { title: 'Business Analyst', text: '', hasText: false }).action === 'unchecked', 're-check: no posting text: the check could not run');
ok(recheckDecision(H, { title: 'Business Analyst', text: BA, salary: '£30,000 - £34,000', l2: m2('2431', '2433', 0.9, BAQ), l3: l3('2431', 0.9, BAQ) }).action === 'withdraw', 're-check: stated base under the code minimum: withdrawn');
const bk = backupEntry({ ID: 1, Company: 'Fictional Co', Role: 'Marketing Executive', Status: 'Shortlisted', Notes: 'old note', 'Next Action': 'APPLY TODAY (2): apply' }, [{ __row: 9, Name: 'A Person', Notes: 'draft', 'Follow-up (draft)': 'x' }]);
const rw = restoreWrites(JSON.parse(JSON.stringify(bk)));
ok(rw.some(w => w.col === 'Status' && w.value === 'Shortlisted') && rw.some(w => w.col === 'Next Action' && w.value === 'APPLY TODAY (2): apply') && rw.some(w => w.sheet === 'Outreach' && w.row === 9 && w.col === 'Notes' && w.value === 'draft'),
  're-check: the saved file puts a row back (Status, Next Action, Notes and its Outreach cells)');
const mk = (id, n, lane, mkt = 'UK') => ({ id, market: mkt, next_action: `APPLY TODAY (${n}): Apply`, uk_lane: lane, uk_level: 'Likely RQF 6', uk_check: 'two checks 2026-12-12: a / a' });
const ren = renumberMarks(H, [mk(1, 1, 'Sales'), mk(2, 2, 'Core'), mk(3, 3, '', 'UAE'), mk(4, 4, 'Professional'), mk(5, 5, 'Professional')], new Set(['4']));
ok(JSON.stringify(ren.map(x => [x.id, x.now])) === JSON.stringify([[4, 'Apply'], [2, 'APPLY TODAY (1): Apply'], [5, 'APPLY TODAY (2): Apply'], [1, 'APPLY TODAY (4): Apply']]),
  're-check: marks removed from dropped rows; UK rows reordered by lane; renumbered from 1 (' + JSON.stringify(ren.map(x => [x.id, x.now])) + ')');

// ---- wiring and files ----
const B = fs.readFileSync(path.join(root, 'src/build.mjs'), 'utf8');
ok(/link\('Score & Gates', 'UK Second Check\?'\)/.test(B) && /link\('UK Check Gates', 'Role-first Contact\?'\)/.test(B) && /link\('Rescore Gates', 'UK Recheck\?'\)/.test(B), 'wiring: the second check after Score & Gates and after a pick re-score');
ok(/'Read Official Status'/.test(B) && /official_status\.js/.test(B), 'wiring: the run reads the official data status file');
const S = R('score_gates.js'), BRO = R('build_run_output.js');
ok(/ukGate\(/.test(S) && /'uk job code'/.test(S) && /ukColumns\(/.test(BRO) && /ukNotesLine\(/.test(BRO), 'Score & Gates holds by the check; Build Run Output writes the columns and the Notes line');
const schema = JSON.parse(fs.readFileSync(path.join(root, 'sample-data/workbook_schema.json'), 'utf8')).pipeline;
ok(['UK Job Code', 'UK Skill Level', 'UK Lane', 'UK Min Base Pay', 'UK Code Check'].every(c => schema.agent_columns.includes(c)) && schema.uk_skill_levels.join('|') === 'Likely RQF 6|Shortage list lane|Borderline|Likely RQF 3-5',
  'schema: the five Pipeline columns and the Skill Level list');
const soc = JSON.parse(fs.readFileSync(path.join(root, 'src/data/uk_soc.json'), 'utf8'));
ok(Object.keys(soc.codes || soc).length > 300 && fs.existsSync(path.join(root, 'src/data/uk_ssc_tasks.json')), 'official data files are built (uk_soc.json, uk_ssc_tasks.json)');
let py = '';
try { py = execFileSync('python3', [path.join(root, 'tools/uk_official_data.py'), '--selftest'], { cwd: root, timeout: 60000 }).toString(); } catch (e) { py = String(e.stdout || '') + String(e.message); }
ok(/SELFTEST PASS/.test(py), 'tools/uk_official_data.py --selftest: the parsers on saved fictional pages (' + (py.trim().split('\n').pop() || '').slice(0, 120) + ')');

ok(H.ukColumns({ label: 'tsl', codes: ['3544', '3544'], lane: 'Shortage list', checked: '2026-12-12', l2: { code: '3544' }, l3: { code: '3544', valid: true } })['UK Job Code'] === '3544', 'UK Job Code: a code both checks give is written once');
// quotes the model joined or shortened, from one of 13 Dec's real postings (made-up company name)
{
  const post = "We're looking for a Commercial Finance Analyst to join our Commercial Finance team at Northwind Telecom. What You'll Be Doing Producing weekly and monthly trading reports, identifying trends, risks and opportunities across revenue, margin, sales performance and customer activity. Supporting budgeting, forecasting and reforecasting activities for the Mobile and Connectivity functions. Building and enhancing financial models to support planning, scenario analysis and commercial decision making. Skills and Experience Previous experience as a Business Analyst or Product Analyst, gathering requirements and documenting software, technology or data-driven solutions. Revenue Retention & Growth: Own revenue outcomes across a portfolio of strategic accounts, and hit retention and expansion targets.";
  ok(H.ukQuoteOk('producing weekly and monthly trading reports, budgeting, forecasting, financial analysis', post), 'quote: comma-joined duties with one whole piece are accepted');
  ok(H.ukQuoteOk('Previous experience as a Business Analyst gathering requirements and documenting software, technology or data-driven solutions', post), 'quote: a sentence with three words left out is accepted');
  ok(H.ukQuoteOk('Own revenue outcomes across a portfolio of strategic accounts, hit retention and expansion targets', post), 'quote: "and" dropped is accepted');
  ok(H.ukQuoteOk('Producing weekly and monthly trading reports... Supporting budgeting, forecasting and reforecasting activities', post), 'quote: two sentences joined with "..." are accepted');
  ok(!H.ukQuoteOk('Develop new business opportunities to increase client acquisition and service offerings', post), 'quote: a paraphrase is refused');
  ok(!H.ukQuoteOk('trading reports weekly monthly producing and identifying', post), 'quote: words out of order are refused');
  ok(!H.ukQuoteOk('budgeting, forecasting, recruitment', post), 'quote: short pieces only, one not in the posting, refused');
  const reply = { postings: [{ job_id: 'r1', fit_score: 90 }], soc_code: '3556', soc_second: '3552', soc_confidence: 0.9, soc_evidence: 'x', soc_share: 80 };
  H.liftUkSoc(reply);
  ok(reply.postings[0].soc_code === '3556' && reply.postings[0].soc_share === 80 && !('soc_code' in reply), 'reply: soc fields beside the postings array go to its one posting');
  const two = { postings: [{ job_id: 'a' }, { job_id: 'b' }], soc_code: '3556' }; H.liftUkSoc(two);
  ok(!two.postings[0].soc_code && !two.postings[1].soc_code, 'reply: with two postings lacking them, the stray fields are not guessed');
}

// a Borderline row the planner passes
{
  const br = { market: 'UK', uk_skill_level: 'Borderline', uk_code_check: 'two checks 2026-12-14: 3556 / 3556; sales duties test: 1 of 2' };
  const pp = plannerPasses({ items: [{ id: 48, verdict: 'APPLY', uk_planner_pass: 'duties are account ownership (renewals, QBRs)' }, { id: 49, verdict: 'APPLY' }] });
  ok(packGate(br, { text: 'x'.repeat(400), plannerPass: pp.get('48') }).ok && !packGate(br, { text: 'x'.repeat(400), plannerPass: pp.get('49') }).ok, 'A1.7: a Borderline row with uk_planner_pass passes the pack gate; without it, it does not');
  ok(!packGate({ ...br, uk_skill_level: 'Likely RQF 3-5' }, { text: 'x'.repeat(400), plannerPass: 'yes' }).ok, 'A1.7: uk_planner_pass never lets an RQF 3-5 row through');
}

// UK senior titles at intake
{
  const SH = H.ukSeniorHold;
  ok(SH('Revenue Operations Manager', 'UK', 'x') === 'UK: senior title (manager)' && SH('Lead Data Analyst', 'UK', 'x') === 'UK: senior title (lead)' && SH('Head of GTM', 'UK', 'x') === 'UK: senior title (head)'
    && /director/.test(SH('Director, Strategy', 'UK', 'x')) && /avp/.test(SH('AVP Business Analysis', 'UK', 'x')), 'B1 a: Manager, Lead, Head, Director and AVP titles are held in the UK ("UK: senior title (<word>)")');
  ok(!SH('Revenue Operations Manager', 'UAE', 'x') && !SH('Revenue Operations Manager', 'UK', 'x', { pinned: true }) && !SH('Assistant Manager, Commercial', 'UK', 'x') && !SH('Associate Product Manager', 'UK', 'x'),
    'B1 a: other markets, your own Job Links and junior manager titles are not held');
  ok(!SH('Key Account Manager', 'UK', 'x') && !SH('Senior Account Manager', 'UK', 'x') && !SH('Business Development Manager', 'UK', 'x') && !SH('Sales Manager', 'UK', 'x'), 'B1 b: the UK sales-lane titles go to the sales checker, not the senior hold');
  const T3 = 'Requirements: 2-4 years of experience in commercial analysis.', T5 = 'You will need 5+ years of experience in analytics.';
  ok(!SH('Senior Business Analyst', 'UK', T3) && H.ukSeniorKept('Senior Business Analyst', 'UK', T3) === 'Senior analyst title kept: asks 2-4 years', 'B1 c: a senior analyst asking 2-4 years is kept with the Notes line');
  ok(/asks 5 years/.test(SH('Senior Data Analyst', 'UK', T5)) && /no years stated/.test(SH('Sr. Strategy Analyst', 'UK', 'Join our team.')) && !SH('Senior Data Analyst', 'UK', null), 'B1 c: 5 years or no number: held; no text yet: waits for its text');
  ok(H.seniorFillOf('Senior Business Analyst', 'Senior analyst title kept: asks 2 years').fill_ok === undefined && H.seniorFillOf('Senior Business Analyst', '').fill_ok === false, 'B1 c/d: a kept senior analyst row is a fill (fill_ok); without the line it is not');
}

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
