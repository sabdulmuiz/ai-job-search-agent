// Checks the 5 Dec 2026 planner fix request (10:11 fix task) outside n8n, on made-up companies and people: top-up with waiting
// source roles (5a), a Workday confirmation is no offer (5b), Google redirect links dropped (5c), one person on two Outreach rows
// (5d), the sweep leaves blocked careers sites alone (5e), LinkedIn in the open check for picks only (5f), the approved caps (6.3-6.6),
// follow-ups due (7a), "do not contact" emails (7b), proof by requirement and the outreach templates (7c, 8), contacts outside the
// role's country (7d) and the weekly outreach numbers (7e).
// Usage: node test/check_rules_21.mjs
import fs from 'node:fs';
import { outreachStats, kindOf } from '../tools/outreach_stats_lib.mjs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-05T05:30:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const many = a => ({ first: () => ({ json: a[0] || {} }), all: () => a.map(j => ({ json: j })) });
const $now = { toFormat: () => '2026-12-05', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const FixedDate = class extends Date { static now() { return NOW; } };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'test' }, $now, () => one({}), FixedDate)[0].json;
const mkH = (nodes = {}) => new Function('$', read('_helpers.js') + '\n' + read('_careers.js') + '\n' + read('_sources.js') + '\n' + read('_inbox.js') +
  '\nreturn { inboxType, inboxMatch, inboxPlan, inboxContext, ibTable, liSocialMatch, followupsPlan, realLink, holdLinks, proofPick, signLine, recruiterCovers, hunterAccount, xlDate, companyNoteTexts };')(
  n => n === 'Config' ? one(C) : nodes[n] ? many(nodes[n]) : (() => { throw new Error('node not run: ' + n); })());
const H = mkH();
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };

// ---- 5a: top-up takes waiting role-first roles when no deferred company is left ----
const intake = read('intake.js');
ok(/topupRoleRounds\+\+/.test(intake) && /max_scored: \(RF0\.max_scored \|\| 15\) \+ \(topupRounds \+ topupRoleRounds\)/.test(intake) && /!rest\.length && waitingRoles >/.test(intake),
  '5a: with no deferred company left, the remaining top-up rounds score more waiting job-source roles (roles_per_round each)');

// ---- 5b: a Workday confirmation is no offer ----
ok(H.inboxType('Thank you for your application with Fernhill! We have received your application. Any offer of employment is contingent upon a background check.', 'Thank you for your application with Fernhill!') === 'confirmation',
  '5b: "Thank you for your application with <company>" with a conditional "offer of employment" line is a confirmation');
ok(H.inboxType('Offer of employment. We are pleased to offer you the role of Data Analyst.', 'Offer of employment') === 'offer', '5b: a real offer ("pleased to offer you") is still an offer');
ok(H.inboxType('Thank you for applying. Should we extend an offer, it will be subject to references.', 'Your application') === 'confirmation', '5b: a conditional offer sentence in the body is not an offer');
ok(H.inboxType('Thank you for your application. Unfortunately we will not be progressing your application.', 'Thank you for your application') === 'rejection', '5b: a rejection with a "Thank you for your application" subject stays a rejection');

// ---- 5c: Google redirect links ----
ok(H.realLink('https://www.google.com/goto?url=CAESIQGxyz') === '' && H.realLink('https://www.google.com/url?q=https://boards.example.io/acme/jobs/1&sa=D') === 'https://boards.example.io/acme/jobs/1'
  && H.realLink('https://jobs.example.io/1') === 'https://jobs.example.io/1', '5c: google.com/goto (opaque) is dropped, google.com/url gives its real link, other links unchanged');
{ const row = { 'Job Link': 'https://www.google.com/goto?url=CAESabc', Reason: 'Held. Links: https://jobs.example.io/7 https://www.google.com/goto?url=CAESdef' };
  const links = H.holdLinks(row);
  ok(links.length === 1 && links[0] === 'https://jobs.example.io/7', `5c: held links leave out google.com/goto links (${links.join(' ')})`); }
ok(/const u = realLink\(u0\)/.test(intake) && /job_links_google_redirect/.test(intake), '5c: Intake drops a google.com/goto Job Link before research');

// ---- 5d: one person on two Outreach rows ----
{ const head = ['Name', 'Company', 'Their Role', 'Type', 'Market', 'Channel', 'Date Sent', 'Replied?', 'Reply Date', 'Notes', 'Linked Pipeline ID', 'LinkedIn Profile'];
  const outV = [head, ['Lin (Ivy) Tran', 'Bluebird Cards', 'Lead', 'Alumni referral', 'UK', 'LinkedIn', 46359, '', '', '', 215, ''],
    ['Lin (Ivy) Tran', 'Bluebird Cards', 'Lead', 'Note', 'UK', 'LinkedIn', 46360, '', '', '', 231, '']];
  const outr = H.ibTable({ address: 'Outreach!A1:L3', values: outV });
  const msg = { id: 'a1', receivedDateTime: '2026-12-04T10:00:00Z', from: { emailAddress: { address: 'invitations@linkedin.com', name: 'Ivy Tran via LinkedIn' } }, subject: 'Ivy accepted your invitation', body: { content: '' } };
  const m = H.liSocialMatch(msg, outr);
  ok(m.pid === '231' && m.out.length === 1 && m.out[0].n === 3 && (m.also || []).length === 1 && m.also[0].n === 2, `5d: one person on two rows: matched to the latest Date Sent (row 3, Pipeline 231), the other named (${m.why || m.pid})`);
  const pipe = H.ibTable({ address: 'Pipeline!A1:C3', values: [['ID', 'Company', 'Status'], [215, 'Bluebird Cards', 'Rejected'], [231, 'Bluebird Cards', 'Applied']] });
  const targ = H.ibTable({ address: 'Target Companies!A1:B2', values: [['Company', 'Status'], ['Bluebird Cards', 'Researched']] });
  const plan = H.inboxPlan([m], pipe, outr, targ, '2026-12-05', {});
  ok(plan.lines.some(l => /on 2 Outreach rows; matched to the latest Date Sent .*left alone: row 2/.test(l)) && plan.cells.some(c => c.address === 'J3' && /LinkedIn accepted 2026-12-04/.test(c.values[0][0])) && !plan.cells.some(c => c.address === 'J2'),
    '5d: the plan writes the accept line on the latest row only and names the other row'); }

// ---- 5e: the same-company sweep leaves blocked careers sites alone ----
{ const b = read('board_check_build.js');
  ok(/blockedSites\.add/.test(b) && /if \(blk \|\| siteBlocked\(d\)\) \{ sweep_blocked\.push\(name\); continue; \}/.test(b) && /if \(blk\) \{ sweep_blocked\.push\(name\); continue; \}/.test(b) && /careers site blocked, not read/.test(read('board_check.js')),
    '5e: a careers site whose Careers Board says "blocked <date>" is never read by the sweep (its row links and careers-page tries too), and the summary says so'); }

// ---- 5f: LinkedIn job pages in the open check only for picks and candidates ----
await (async () => {
  const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
  const C2 = { ...C, open_check: { ...C.open_check, pause_ms: 0, linkedin_gap_s: 0 } };
  const code = read('sources_linkedin.js').replace('//@helpers', () => read('_helpers.js')).replace('//@careers', () => read('_careers.js')).replace('//@sources', () => read('_sources.js'));
  const rows = [
    { ID: 1, Company: 'Northwind Retail', Role: 'Data Analyst', Status: 'Shortlisted', Tier: 'A', 'Fit Score': 90, Market: 'UK', 'Next Action': 'APPLY TODAY (1): Apply', 'Job Link': 'https://www.linkedin.com/jobs/view/4100000111/' },
    { ID: 2, Company: 'Fabrikam', Role: 'Business Analyst', Status: 'Shortlisted', Tier: 'B', 'Fit Score': 70, Market: 'UK', 'Next Action': 'Apply', 'Job Link': 'https://www.linkedin.com/jobs/view/4100000222/' }];
  const plan = { li: { search_left: 0, job_left: 20, stopped: '', last_ms: 0 }, state: { open_checked: {} } };
  const seen = [];
  const helpersObj = { httpRequest: async o => { seen.push(o.url); return { statusCode: 200, body: '<html><body><h1>Data Analyst</h1><p>No longer accepting applications</p></body></html>', headers: {} }; } };
  let oc = null;
  try {
    const res = await new AsyncFn('$', '$input', code).call({ helpers: helpersObj },
      n => n === 'Config' ? one(C2) : n === 'Plan Sources' ? one({ plan }) : n === 'Read Pipeline' ? many(rows) : n === 'Read Target Companies' ? many([]) : n === 'Board Check' ? one({ board_titles: {} }) : one({}),
      { first: () => ({ json: { merged: [] } }) });
    oc = res[0].json.open_check;
  } catch (e) { console.log('open check error: ' + e.message); }
  ok(!!oc && oc.routes.linkedin === 1 && !seen.some(u => /4100000222/.test(u)) && oc.left_to_planner === 1,
    `5f: the pick's LinkedIn page is read; the non-pick LinkedIn-only row is left to the planner's morning check (routes ${JSON.stringify(oc && oc.routes)}, left ${oc && oc.left_to_planner})`);
  ok(C.open_check.max_linkedin === 5 && C.open_check.linkedin_max_group === 0, '5f: at most 5 LinkedIn job pages a run, picks only (11 Dec 2026)');
})();

// ---- 6.3-6.6: the approved caps ----
const AP = C.sources.apify;
ok(C.sources.max_postings === 250 && C.llm.daily_budget.stop_scoring_at === 170000, '6.3: max_postings 250 (14 Dec); the Groq day stop stays 170,000');
ok(AP.stop_usd === 9 && AP.budgets.linkedin_details === 2 && AP.budgets.company_search === 1.5 && AP.budgets.indeed === 1.75 && AP.budgets.linkedin_search === 2.5 && AP.details.max_per_run === 25
  && AP.company_search.max_jobs === 120 && AP.company_search.max_names === 100 && AP.indeed.countries_per_run === 2 && AP.indeed.incremental === false, '6.4: Apify stop $9.00, budgets (Indeed 1.75 since the 10 Dec career-site trial), details 25 a run, company search 120 jobs and 100 names, Indeed 2 countries a run, incremental off');
ok(C.sources.jsearch.per_day === 6 && C.sources.jsearch.month_cap === 190 && C.sources.jsearch.searches.filter(s => s.market === 'UK').length === 5 && C.sources.jsearch.searches.filter(s => s.market === 'Gulf').length === 1,
  '6.5: JSearch six a day (five UK title sets, one Gulf), month cap 190');
ok(C.caps.hunter_daily_cap === 4 && C.caps.hunter_min_left === 5, '6.6: Hunter 4 lookups a run, none at 5 credits or fewer');
{ const acct = left => mkH({ 'Hunter Account': [{ data: { reset_date: '2026-12-18', requests: { credits: { available: 50, used: 50 - left } } } }] }).hunterAccount();
  ok(acct(40).budget === 3 && acct(5).budget === 0 && acct(6).budget === 0 && acct(7.5).budget === 0 && acct(30).budget === 2, '6.6: the run\'s Hunter budget is 0 once credits left are 5 or fewer (and never takes them below 5)'); }

// ---- 7a: follow-ups due ----
{ const D = H.xlDate('2026-12-07');   // a Monday
  const pipeV = [['ID', 'Company', 'Role', 'Market', 'Track', 'Applied Date', 'Outreach Date', 'Status', 'Notes'],
    [301, 'Harbor Analytics', 'Revenue Analyst', 'UK', 'GTM', D - 14, '', 'Applied', ''],
    [302, 'Dune Logistics', 'Business Analyst', 'UAE', 'BA', D - 14, '', 'Applied', ''],
    [303, 'Lantern Labs', 'Data Analyst', 'UK', 'BA', D - 10, '', 'Applied', '']];
  const OH = ['Name', 'Company', 'Their Role', 'Type', 'Market', 'Channel', 'Date Sent', 'Replied?', 'Reply Date', 'Follow-up Due', 'Linked Pipeline ID', 'Outcome', 'Notes', 'LinkedIn Profile', 'LinkedIn Note (draft)', 'Follow-up Sent', 'Follow-up (draft)', 'Next Follow-up'];
  const outV = [OH,
    ['Ana Holt', 'Harbor Analytics', 'RevOps Lead', 'Hiring team', 'UK', 'LinkedIn', D - 12, '', '', '', 301, '', 'Note, 2026-11-25, invitation\nLinkedIn accepted 2026-11-28', '', 'Hi Ana', '', '', ''],
    ['Bo Rami', 'Dune Logistics', 'Analytics Lead', 'Hiring team', 'UAE', 'LinkedIn', D - 12, '', '', '', 302, '', 'LinkedIn accepted 2026-11-27', '', 'Hi Bo', '', '', ''],
    ['Cy Penn', 'Lantern Labs', 'Analyst', 'Alumni', 'UK', 'LinkedIn', D - 6, '', '', '', 303, '', 'LinkedIn accepted 2026-12-03', '', 'Hi Cy', '', '', ''],
    ['Di Vos', 'Lantern Labs', 'Analyst', 'Hiring team', 'UK', 'LinkedIn', D - 25, '', '', '', 303, '', 'Note, 2026-11-12, invitation', '', 'Hi Di', '', '', ''],
    ['Ed Mak', 'Harbor Analytics', 'Analyst', 'Hiring team', 'UK', 'LinkedIn', D - 20, '', '', '', 301, '', 'LinkedIn accepted 2026-11-18', '', 'Hi Ed', D - 10, '', D - 3],
    ['Fay Orr', 'Harbor Analytics', 'Analyst', 'Hiring team', 'UK', 'LinkedIn', D - 20, '', '', '', 301, '', 'Note, 2026-11-17, invitation\nInvitation withdrawn 2026-12-04', '', 'Hi Fay', '', '', '']];
  const pipe = H.ibTable({ address: 'Pipeline!A1:I4', values: pipeV }), outr = H.ibTable({ address: 'Outreach!A1:R7', values: outV });
  const fs5 = H.followupsPlan(pipe, outr, '2026-12-05'), fp = H.followupsPlan(pipe, outr, '2026-12-07'), fp8 = H.followupsPlan(pipe, outr, '2026-12-08');
  const due = (p, n) => (p.due.find(d => d.name === n) || {}).due;
  ok(due(fp, 'Ana Holt') === '2026-12-07' && !fs5.due.some(d => d.name === 'Ana Holt'), '7a: due 7 days after the acceptance (28 Nov + 7 = Saturday 5 Dec), moved to Monday 7 Dec');
  ok(due(fp, 'Bo Rami') === '2026-12-06', '7a: a Gulf role\'s due day on a Friday (27 Nov + 7 = 4 Dec) moves past Friday and Saturday to Sunday 6 Dec');
  ok(!fp.due.some(d => d.name === 'Cy Penn') && due(fp8, 'Cy Penn') === '2026-12-08', '7a: an alum who accepted on Thursday 3 Dec is due 3 working days later (Tuesday 8 Dec)');
  ok(fp.pending.length === 1 && fp.pending[0].name === 'Di Vos' && fp.pending[0].days_pending === 25 && fp.pending[0].withdraw && !fp.due.some(d => d.name === 'Di Vos'),
    '7a: a pending invitation is listed apart with its days pending, 21+ marked withdraw, never due');
  ok(!fp.due.some(d => d.name === 'Ed Mak') && !fp.pending.some(d => d.name === 'Ed Mak'), '7a: one follow-up per Outreach row, ever (Follow-up Sent filled)');
  ok(!fp.due.some(d => d.name === 'Fay Orr') && !fp.pending.some(d => d.name === 'Fay Orr'), '9: a withdrawn invitation is neither due nor pending'); }

// ---- 7b: "do not contact" emails ----
{ const pipe = H.ibTable({ address: 'Pipeline!A1:D2', values: [['ID', 'Company', 'Role', 'Status'], [205, 'Velo Solutions', 'Business Analyst', 'Applied']] });
  const outr = H.ibTable({ address: 'Outreach!A1:D3', values: [['Name', 'Company', 'Email', 'Notes'], ['Cara Gant', 'Velo Solutions', '', 'Note, 2026-12-04, invitation'], ['Dev Roy', 'Velo Solutions', '', '']] });
  const targ = H.ibTable({ address: 'Target Companies!A1:C2', values: [['Company', 'Website Domain', 'Status'], ['Velo Solutions', 'velo.example', 'Researched']] });
  const ctx = H.inboxContext(pipe, outr, targ);
  const msg = { id: 'v1', receivedDateTime: '2026-12-04T16:47:00Z', from: { emailAddress: { address: 'careers@velo.example', name: 'Velo Careers' } }, subject: 'Your application to Velo Solutions',
    body: { content: 'Thank you for applying for the Business Analyst role. We would ask you not to contact anyone on the client services or sales teams direct.' } };
  const m = H.inboxMatch(msg, ctx);
  ok(m.no_contact === true && m.type === 'confirmation', '7b: a confirmation that asks applicants not to contact staff is flagged');
  const plan = H.inboxPlan([m], pipe, outr, targ, '2026-12-05', {});
  const notes = plan.cells.filter(c => c.sheet === 'Outreach' && /^D/.test(c.address)).map(c => c.values[0][0]);
  ok(notes.length === 2 && notes.every(n => /Not sending: the company asks applicants not to contact staff \(email 2026-12-04\)/.test(n)) && plan.lines.some(l => /Do not contact: Velo Solutions/.test(l)),
    '7b: every Outreach row of the company gets "Not sending: the company asks applicants not to contact staff" once, and the plan says so'); }

// ---- 7c and 8: proof by requirement, templates, sign-off ----
{ const desc = 'About us: we sell software. Requirements: Strong SQL and Excel skills for weekly reporting. Experience with HubSpot is a plus.';
  const p1 = H.proofPick('GTM', desc, []);
  ok(p1.need === 'data' && p1.proof === C.proof_by_need.data, `7c: the proof follows the posting's top requirement (SQL, Excel, reporting -> ${p1.need})`);
  const p2 = H.proofPick('GTM', desc, ['Hi Ana, I applied ... ' + C.proof_by_need.data + ' What matters most?']);
  ok(p2.proof !== C.proof_by_need.data && p2.need === 'gtm', `7c: a proof already sent to someone else at the company is not used again (next: ${p2.need})`);
  ok(H.proofPick('BA', 'We are a friendly team.', []).proof === C.fallback_proof.BA, '7c: no need found: the track\'s proof point');
  ok(H.signLine() === 'Best, ' + C.sender_first_name, '8: the first-message sign-off is "Best, <name>"');
  const firsts = [...Object.values(C.outreach.kinds), C.alumni.template, C.alumni.template_short];
  ok(firsts.every(t => !/referr/i.test(t)) && /referring/i.test(C.alumni.referral_template), '8: no referral ask in any first-message template; the referral ask is the alum\'s second message');
  ok(/thanks for connecting/i.test(C.follow_up.template) && !/\[Ask\][\s\S]*\n/.test(C.follow_up.template), '8: the follow-up is template 7 (thanks for connecting, no sign-off)'); }
await (async () => {
  const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
  const code = read('build_draft_prompt.js').replace('//@helpers', () => read('_helpers.js'));
  const outRows = [{ Name: 'Ana Holt', Company: 'Fable Bank', 'LinkedIn Note (draft)': 'Hi Ana, ... ' + C.proof_by_need.data + ' What matters most to you in this hire?\nBest, Alex' }];
  const run = p => new AsyncFn('$', '$input', '$runIndex', code)(n => n === 'Config' ? one(C) : n === 'Read Outreach' ? many(outRows) : (() => { throw new Error('node not run: ' + n); })(), one(p), 0).then(r => r[0].json);
  const base = { company: 'Fable Bank', role: 'Business Analyst', market: 'UK', tier: 'A', track: 'BA', contact_name: 'Ben Cole', contact_role: 'Senior Analyst', contact_rung: 'role-first search', variant_id: 1, channel: 'linkedin',
    description: 'Requirements: SQL, Excel and weekly reporting for the sales team. You will build dashboards.' };
  const b = await run(base);
  ok(b.outreach_template === 'team' && /TEMPLATE \(team\): .*saw you're a \[Their title\] there/.test(b.llm_body.messages[1].content), '8: a team member found by a search gets template 2 (team member)');
  ok(b.proof_point !== C.proof_by_need.data && b.proof_need !== 'data', `7c: the proof already sent to Ana at Fable Bank is not given again for Ben (got ${b.proof_need})`);
  ok(b.draft_ask === C.outreach.questions.team[0] && /code adds "Best, Alex" on its own line/.test(b.llm_body.messages[1].content) && /Never ask for a referral/.test(b.llm_body.messages[0].content),
    '8: the closing question is the kind\'s own; the prompt says the sign-off is "Best, <name>" and never to ask for a referral');
  const r = await run({ ...base, contact_name: 'Ida Moss', contact_role: 'Talent Acquisition Partner', contact_rung: 'recruiter (role-first fallback, picked by code)' });
  ok(r.outreach_template === 'recruiter' && r.outreach_type === 'Recruiter', '8: a recruiter gets template 3');
  const h = await run({ ...base, contact_name: 'Jo Park', contact_role: 'Head of Analytics', contact_rung: 'named in the posting' });
  ok(h.outreach_template === 'hiring_manager' && h.outreach_type === 'Hiring team', '8: the person the posting names gets template 1 (hiring manager or poster)');
})();
{ const parse = read('parse_draft.js').replace('//@helpers', () => read('_helpers.js'));
  const ASK = C.outreach.questions.team[0];
  const st = { company: 'Mirage Pay', role: 'Risk Data Analyst', track: 'BA', tier: 'A', market: 'UK', contact_name: 'Sara Haddad', contact_role: 'Analyst', linkedin_url: 'https://www.linkedin.com/in/sara-h', job_link: 'https://jobs.example/1',
    channel: 'linkedin', variant_id: '1', draft_ask: ASK, outreach_kind: 'hiring_manager', outreach_type: 'Hiring team', want_inmail: false, holds: [], llm_ok: true, proof_point: C.proof_by_need.data,
    allowed_text: [C.profile, ASK, 'Risk Data Analyst', 'UK', C.proof_by_need.data].join(' ') };
  const reply = note => ({ choices: [{ message: { content: JSON.stringify({ linkedin_note: note, email_subject: '', email_body: '', inmail_subject: '', inmail_body: '' }) } }] });
  const runP = s => new Function('$input', '$', parse)(one(s), n => one(n === 'Config' ? C : {}))[0].json.row_result;
  const good = `Hi Sara, I've applied for the Risk Data Analyst role at Mirage Pay and saw you're an Analyst there. ${C.proof_by_need.data} ${ASK}`;
  const r1 = runP({ ...st, llm_response: reply(good) });
  const n1 = r1.outreach_row['LinkedIn Note (draft)'];
  ok(n1 === good + '\nBest, ' + C.sender_first_name && n1.length <= 300, `8: a note that follows the rules is kept, with "Best, <name>" on its own line, 300 at most (${n1.length})`);
  const ref = `Hi Sara, I've applied for the Risk Data Analyst role at Mirage Pay. ${C.proof_by_need.data} Would you be open to referring me?`;
  const r2 = runP({ ...st, llm_response: reply(ref) });
  ok(!/referr/i.test(r2.outreach_row['LinkedIn Note (draft)']) && /LinkedIn note \(referral ask\) built from the template/.test(r2.outreach_row.Notes), '8: a first message that asks for a referral is rebuilt from the template');
  const two = `Hi Sara, I've applied for the Risk Data Analyst role at Mirage Pay. I won 10+ clients and grew pipeline 30%. ${C.proof_by_need.data} ${ASK}`;
  const allowed2 = st.allowed_text + ' 10+ 30%';
  const r3 = runP({ ...st, allowed_text: allowed2, llm_response: reply(two) });
  ok(!/30%/.test(r3.outreach_row['LinkedIn Note (draft)']) && /more than one number/.test(r3.outreach_row.Notes), '8: a note with more than one number is rebuilt from the template'); }
{ const al = read('alumni_rows.js'), bro = read('build_run_output.js');
  ok(/'LinkedIn Note \(draft\)': note \+ '\\n' \+ signLine\(\)/.test(al) && /followups\.push\(\{ name: .*text \}\);/.test(bro) && /referral_template/.test(bro),
    '8: alumni first notes end "Best, <name>"; follow-up drafts have no sign-off; an alum\'s follow-up draft is the referral ask (template 6)'); }

// ---- 7d: contacts outside the role's country ----
ok(H.recruiterCovers('Talent Acquisition Partner, EMEA', 'UK') === 'EMEA' && H.recruiterCovers('Senior Recruiter - MENA', 'UAE') === 'MENA' && H.recruiterCovers('Analytics Manager EMEA', 'UK') === ''
  && H.recruiterCovers('Recruiter, APAC', 'UK') === '', '7d: a recruiter whose title covers the role\'s market is the one exception besides the hiring manager or poster');
ok(/contact_exception: best\.exc/.test(read('score_gates.js')) && /allowed as \$\{p\.contact_exception\}/.test(read('parse_draft.js')) && /recruiterCovers\(x\.head, r\.market\)/.test(read('rf_contact_pick.js')),
  '7d: Score Gates and the role-first picker allow it, and Contact Check says which exception was used');

// ---- 7e: weekly numbers by contact kind ----
{ const V = [['Name', 'Type', 'Their Role', 'Channel', 'Date Sent', 'Replied?', 'Notes'],
    ['A', 'Hiring manager', 'Head of Data', 'LinkedIn', '2026-12-03', 'Yes', 'LinkedIn accepted 2026-12-03'],
    ['B', 'Hiring team', 'Analyst', 'LinkedIn', '2026-12-01', '', 'LinkedIn accepted 2026-12-02'],
    ['C', 'Recruiter', 'Talent Partner', 'LinkedIn', '2026-11-20', '', ''],
    ['D', 'Alumni referral', 'Analyst', 'LinkedIn', '2026-12-04', '', ''],
    ['E', 'Note', 'Recruiter', 'LinkedIn', '2026-12-04', '', ''],
    ['F', 'Follow-up', 'Analyst', 'LinkedIn', '2026-12-04', '', ''],
    ['G', 'Hiring team', 'Analyst', 'Email', '2026-12-04', '', '']];
  const s = outreachStats(V, '2026-12-05');
  ok(s[7]['Hiring team'].sent === 1 && s[7]['Hiring team'].replied === 1 && s[7]['Team member'].sent === 1 && s[7]['Team member'].accepted === 1 && s[7].Recruiter.sent === 1 && s[30].Recruiter.sent === 2
    && s[7]['Alumni referral'].sent === 1 && s[7]['Team member'].accept_rate === 100, '7e: sent, accepted and replied by kind for 7 and 30 days (follow-ups and emails left out)');
  ok(kindOf('Note', 'Talent Acquisition Lead') === 'Recruiter' && kindOf('Note', 'Product Manager') === 'Hiring team' && kindOf('Alumni', '') === 'Alumni referral', '7e: a logged Note is sorted by the contact\'s title'); }

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
