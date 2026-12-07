// Checks the 3 Dec 2026 evening request (the user, 17:31-18:11) outside n8n, on made-up rows and names: the admin-role hold, the
// "Not currently accepting applications" wording, the UK salary warning, the Follow-ups due and Log outreach links (plan, pages,
// workflow branches), LinkedIn accepted / message emails in the inbox step, the referral asks left out of the Outreach sync, the
// Pipeline snapshot and the Weekly KPIs split in the template.
// Usage: node test/check_rules_14.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-03T14:00:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => '2026-12-03', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.started_ms = NOW; C.today = '2026-12-03'; C.dry_run = false; C.write_enabled = true; C.excel_workbook_id = 'TESTBOOK'; C.inbox = { ...C.inbox, write: true };
C.sender_first_name = 'Alex';
const items = arr => ({ first: () => ({ json: arr[0] }), all: () => arr.map(j => ({ json: j })) });
const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
const src = f => read(f).replace('//@helpers', () => read('_helpers.js')).replace('//@inbox', () => read('_inbox.js'));
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const H = new Function('$', read('_helpers.js') + '\n' + read('_inbox.js') + `
return { sha256, xlDate, adminHold, ukPayWarn, pickWhy, liSocial, liSocialMatch, inboxCandidate, inboxContext, inboxMatch, inboxPlan, ibTable,
  followupsPlan, logOutreachPlan, pipelineRows, OUT_FOLLOW_F, liKey, firstNote, followText };`)(n => { if (n === 'Config') return one(C); throw new Error('x'); });

// 1. admin roles (item 7)
ok(H.adminHold('Sales Operations, Key Account & Integration Administrator') && H.adminHold('Administrative Assistant') && H.adminHold('Office Admin')
  && H.adminHold('Systems Administration Assistant'), 'admin, administrator and administrative titles are held');
ok(!H.adminHold('Salesforce Administrator') && !H.adminHold('HubSpot Admin') && !H.adminHold('CRM Administrator') && !H.adminHold('Business Analyst')
  && !H.adminHold('Revenue Operations Administrator'), 'Salesforce, HubSpot, CRM and RevOps admin titles and other titles are kept');
ok(/^Admin role: not a target$/.test(H.adminHold('Admin Coordinator')), 'the hold reason is "Admin role: not a target"');
ok(/adminHold\(p\.title\)/.test(read('filter_postings.js')) && /adminHold\(d\.title\)/.test(read('intake.js')) && /'admin role'/.test(read('_helpers.js')),
  'Filter Postings, role-first Intake and the daily picks use the admin hold');

// 2. closed wording (item 8)
ok((C.open_check.linkedin_phrases || []).includes('Not currently accepting applications') && (C.open_check.linkedin_phrases || []).includes('No longer accepting applications')
  && C.open_check.closed_phrases.includes('not currently accepting applications') && /linkedin_phrases/.test(read('sources_linkedin.js')),
  'the open check reads "Not currently accepting applications" as closed, on LinkedIn and company pages');

// 3. UK salary warning (item 10)
ok(/new-entrant rate \(£33,400\): sponsorship unlikely/.test(H.ukPayWarn('£30,000 per year', 'UK')), 'UK £30,000 a year: below the new-entrant rate');
ok(/only meets the new-entrant rate .*general £41,700/.test(H.ukPayWarn('£35,000 to £40,000 per year', 'UK')) && /only meets/.test(H.ukPayWarn('£38k', 'UK')), 'UK £35,000-£40,000 or £38k: only the new-entrant rate');
ok(H.ukPayWarn('£45,000 per year', 'UK') === '' && H.ukPayWarn('€30,000 per year', 'Ireland') === '' && H.ukPayWarn('£300 per day', 'UK') === '' && H.ukPayWarn('', 'UK') === '',
  'no warning at £41,700+, outside the UK, for a day rate or with no salary');
ok(C.uk_salary_check.new_entrant === 33400 && C.uk_salary_check.general === 41700 && /ukPayWarn\(pf\.text, p\.job_market\)/.test(read('score_gates.js')), 'the two figures are in Config; Score & Gates writes the Notes line');

// 4. Follow-ups due (item 1)
const D = H.xlDate('2026-12-03');
const PH = ['ID', 'Company', 'Role', 'Market', 'Track', 'Applied Date', 'Outreach Date', 'Status', 'Notes'];
const pipeV = [PH,
  [101, 'Harbor Analytics', 'Revenue Operations Analyst', 'UK', 'GTM', D - 10, D - 9, 'Outreach Sent', ''],
  [102, 'Lantern Labs', 'Data Analyst', 'UAE', 'BA', D - 2, '', 'Applied', ''],
  [103, 'Quiet Co', 'Office Analyst', 'UK', 'BA', D - 12, D - 11, 'Rejected', ''],
  [104, 'Willow Freight', 'Business Analyst (Fixed Term)', 'UK', 'BA', D - 1, '', 'Applied', ''],
  [105, 'Juniper Cloud', 'Strategy Analyst', 'Ireland', 'STRAT', D - 8, D - 8, 'Interview 1', ''],
  [106, 'Maple Data', 'BI Analyst', 'UK', 'BA', '', '', 'Shortlisted', '']];
const OH = ['Name', 'Company', 'Their Role', 'Type', 'Market', 'Channel', 'Date Sent', 'Replied?', 'Reply Date', 'Follow-up Due', 'Linked Pipeline ID', 'Outcome', 'Notes',
  'LinkedIn Profile', 'LinkedIn Note (draft)', 'Follow-up Sent', 'Follow-up (draft)', 'Next Follow-up'];
const outV = [OH,
  ['dana reed', 'Harbor Analytics', 'Head of RevOps', 'Hiring manager', 'UK', 'LinkedIn', D - 9, '', '', D - 2, 101, '', 'Sent 2026-11-24 (marked by the Mark Sent link)', 'https://uk.linkedin.com/in/dana-reed-test/', 'Hi Dana, ...', '', '', ''],
  ['Omar Test', 'Harbor Analytics', 'RevOps Lead', 'Hiring team', 'UK', 'LinkedIn', D - 8, '', '', D - 1, 101, '', 'LinkedIn accepted 2026-11-27', 'https://www.linkedin.com/in/omar-test', 'Hi Omar', '', 'Hi Omar, own follow-up draft.\nAlex', ''],
  ['Sami Noor', 'Quiet Co', 'Manager', 'Hiring manager', 'UK', 'LinkedIn', D - 11, '', '', '', 103, '', '', '', '', '', '', ''],
  ['Lena Park', 'Juniper Cloud', 'Strategy Lead', 'Hiring manager', 'Ireland', 'LinkedIn', D - 8, '', '', D - 1, 105, '', '', '', '', '', '', ''],
  ['Rae Moss', 'Harbor Analytics', 'Analyst', 'Hiring team', 'UK', 'LinkedIn', D - 20, '', '', D - 13, 101, '', '', '', '', D - 10, '', D + 2],
  ['Kit Vale', 'Harbor Analytics', 'Analyst', 'Hiring team', 'UK', 'Email', D - 9, 'Yes', D - 3, '', 101, '', '', '', '', '', '', ''],
  ['Ari Lune', 'Lantern Labs', 'Analytics Lead', 'Alumni referral', 'UAE', 'LinkedIn', D, '', '', D + 7, 102, '', 'Alumni referral, 2026-12-03, invitation', '', '', '', '', '']];
const pipe = H.ibTable({ address: 'Pipeline!A1:I7', values: pipeV }), outr = H.ibTable({ address: 'Outreach!A1:R8', values: outV });
const fp = H.followupsPlan(pipe, outr, '2026-12-03');
// only connected contacts are due, 7 days after the later of Date Sent and the acceptance; pending invitations
// are listed apart; one follow-up per row (Rae Moss already had one)
const fp4 = H.followupsPlan(pipe, outr, '2026-12-04');
ok(fp.due.length === 0 && fp4.due.map(d => d.name).join() === 'Omar Test', 'A) due: connected only, 7 days after the acceptance (Omar: accepted 27 Nov, due 4 Dec); Rejected, Interview, replied and followed-up rows left out');
const d1 = fp4.due[0];
ok(d1.row === 3 && d1.pid === '101' && d1.state === 'connected' && d1.accepted === '2026-11-27' && d1.due === '2026-12-04' && d1.own_draft && d1.draft.startsWith('Hi Omar, own follow-up draft'), 'A) connected (LinkedIn accepted in Notes), the acceptance date, the due day and the row\'s own follow-up draft');
ok(fp.pending.map(x => x.name).join() === 'dana reed,Ari Lune' && fp.pending[0].days_pending === 9 && !fp.pending[0].withdraw && fp.pending[0].profile.includes('dana-reed-test'), 'pending, no follow-up: invitations not accepted, with days pending');
ok(/^Hi Dana, following up on my note about the Revenue Operations Analyst role at Harbor Analytics\. [^\n]+$/.test(H.followText('dana reed', 'Revenue Operations Analyst', 'Harbor Analytics')) && !/\d/.test(H.followText('dana reed', 'Revenue Operations Analyst', 'Harbor Analytics').replace(C.followups.follow_ask, '')),
  'A) a follow-up written from the note: capitalised name, the role and company only, no numbers, no sign-off (5 Dec 2026)');
ok(fp.none.map(n => n.pid).join() === '104', 'B) Status Applied with an Applied Date and no Outreach row with a Date Sent (102 has a referral ask sent)');
const n0 = fp.none[0];
ok(n0.search === 'https://www.linkedin.com/search/results/people/?keywords=Willow%20Freight%20analytics' && /^Hi \[Name\], \[one detail from their post or this posting\] caught my eye, so I've applied for the Business Analyst \(Fixed Term\) role at Willow Freight\. .+ What matters most to you in this hire\?\nBest, Alex$/.test(n0.note)
  && n0.note.length <= 300 && n0.notes.length === 3 && /What does the team value most in the role\?\nBest, Alex$/.test(n0.notes[1].text),
  'B) people-search link (company + team words, no company page known) and first-contact notes in the contact order (template 1 first, 7 Dec; full title, 3 Dec night) with [Name], a proof point, under 300 characters');

// 5. Log outreach (item 2)
const lp = q => H.logOutreachPlan(pipe, outr, { date: '2026-12-03', sent_as: 'invitation', ...q });
const a1 = lp({ pid: '104', type: 'Alumni referral', name: 'jo test-smith', title: 'Partner Manager at Willow Freight', profile: '' });
const pc = (p, addr) => (p.cells.find(c => c.address === addr) || {}).values;
ok(a1.append && a1.append.Name === 'Jo Test-Smith' && a1.append.Type === 'Alumni referral' && a1.append['Date Sent'] === D && a1.append['Linked Pipeline ID'] === 104 && a1.append.Company === 'Willow Freight'
  && a1.append.Market === 'UK' && a1.append.Notes === 'Alumni referral, 2026-12-03, invitation' && a1.append['Follow-up Due'] === H.OUT_FOLLOW_F, 'new row: name, title, type, Pipeline ID, company and market from Pipeline, Date Sent, Notes, the Follow-up Due formula');
ok(/Referral ask sent to Jo Test-Smith 2026-12-03$/.test(String(pc(a1, 'I5'))) && !pc(a1, 'H5') && !pc(a1, 'G5'), 'Alumni referral: Pipeline Notes line, Status and Outreach Date unchanged');
const n1 = lp({ pid: '104', type: 'Note', name: 'Bea Holt', title: 'Analytics Lead', profile: 'https://www.linkedin.com/in/bea-holt-test', sent_as: 'message' });
ok(n1.append && String(pc(n1, 'H5')) === 'Outreach Sent' && String(pc(n1, 'G5')) === String(D) && n1.append.Notes === 'Note, 2026-12-03, message', 'Note on an Applied row: new row, Pipeline Outreach Date and Applied -> Outreach Sent');
const f1 = lp({ pid: '101', type: 'Follow-up', name: 'Dana Reed', profile: 'https://www.linkedin.com/in/dana-reed-test', sent_as: 'message' });
ok(!f1.append && String(pc(f1, 'P2')) === String(D) && String(pc(f1, 'R2')) === String(D + 7) && /Follow-up sent 2026-12-03 \(message\)$/.test(String(pc(f1, 'M2'))) && !f1.cells.some(c => c.sheet === 'Pipeline'),
  'same profile and Pipeline ID: a follow-up on that row (Follow-up Sent, Next Follow-up a week on, Notes), no new row, Pipeline unchanged');
const f2 = lp({ pid: '101', type: 'Follow-up', row: '6', sent_as: 'message' });
ok(!f2.append && !pc(f2, 'P6') && String(pc(f2, 'R6')) === String(D + 7), 'row=: a second follow-up keeps the first Follow-up Sent and moves Next Follow-up');
ok(lp({ pid: '101', type: 'Follow-up', row: '4', sent_as: 'message' }).error && lp({ pid: '999', type: 'Note', name: 'X Y' }).error && lp({ pid: '104', type: 'Hello', name: 'X Y' }).error
  && lp({ pid: '104', type: 'Note', name: 'X Y', sent_as: 'fax' }).error, 'a row of another Pipeline ID, an unknown ID, a bad type or sent_as change nothing');
const outDup = H.ibTable({ address: 'Outreach!A1:R9', values: [...outV, ['Jo Test-Smith', 'Willow Freight', 'Partner Manager', 'Alumni referral', 'UK', 'LinkedIn', D, '', '', '', 104, '', '', '', '', '', '', '']] });
const dup = H.logOutreachPlan(pipe, outDup, { date: '2026-12-03', pid: '104', type: 'Alumni referral', name: 'Jo Test-Smith', sent_as: 'invitation' });
ok(!dup.append && !dup.cells.length && /already logged/.test(dup.results[0]), 'the same contact logged twice on one day: "already logged", nothing changed');
ok(H.liKey('https://ie.linkedin.com/in/john-b-test/?x=1') === H.liKey('https://www.linkedin.com/in/john-b-test'), 'profile links match whatever the country subdomain, slash or query');

// 6. LinkedIn accepted / message emails (item 3)
const mail = (from, subject, body = '') => ({ id: subject, from: { emailAddress: { address: from, name: 'LinkedIn' } }, subject, receivedDateTime: '2026-12-03T09:00:00Z', body: { content: body } });
const ctx = H.inboxContext(pipe, outr, H.ibTable(null));
const acc = mail('invitations@linkedin.com', 'Dana Reed accepted your invitation'), msg = mail('messages-noreply@linkedin.com', 'Lena Park sent you a new message');
const unk = mail('invitations@linkedin.com', 'Pat Unknown accepted your invitation'), job = mail('jobs-noreply@linkedin.com', 'New jobs for you');
ok(H.inboxCandidate(acc, ctx) === 'li_social' && H.inboxCandidate(msg, ctx) === 'li_social' && H.inboxCandidate(unk, ctx) === 'li_social' && H.inboxCandidate(job, ctx) !== 'li_social',
  'LinkedIn accepted and message emails are read (before skip_senders); other LinkedIn mail is not');
const ma = H.inboxMatch(acc, ctx), mm = H.inboxMatch(msg, ctx), mu = H.inboxMatch(unk, ctx);
ok(ma.type === 'li_accepted' && !ma.why && ma.out.length === 1 && mm.type === 'reply' && !mm.why && mu.why === 'LinkedIn: Pat Unknown not in Outreach', 'matched by name (any case); an unknown name is not matched and never guessed');
const plan = H.inboxPlan([ma, mm, mu], pipe, outr, H.ibTable(null), '2026-12-03', {});
const pcell = a => (plan.cells.find(c => c.address === a) || {}).values;
ok(/LinkedIn accepted 2026-12-03$/.test(String(pcell('M2'))), 'accepted: Outreach Notes "LinkedIn accepted <date>" (followups-due then shows connected)');
ok(String(pcell('H5')) === 'Yes' && String(pcell('I5')) === String(D) && /LinkedIn message 2026-12-03, set by agent/.test(String(pcell('M5'))), 'message: Replied? Yes, Reply Date and a Notes line');
const notMoved = !plan.cells.some(c => c.sheet === 'Pipeline' && c.address === 'H6');
ok(notMoved, 'a reply on a row at Interview 1 does not move its Status back');
const p2 = H.inboxPlan([H.inboxMatch(mail('messages-noreply@linkedin.com', 'Dana Reed replied to your message'), ctx)], pipe, outr, H.ibTable(null), '2026-12-03', {});
ok(String((p2.cells.find(c => c.sheet === 'Pipeline' && c.address === 'H2') || {}).values) === 'Replied', 'a reply on an Outreach Sent row moves Pipeline to Replied');
ok(!H.inboxPlan([], pipe, outr, H.ibTable(null), '2026-12-03', {}).cells.some(c => c.sheet === 'Pipeline' && c.address === 'H3'), 'a sent referral ask (Type Alumni referral) does not move its Applied row to Outreach Sent');
ok(/LinkedIn names not matched to Outreach/.test(read('summary_build.js')), 'the morning summary lists LinkedIn names not matched');

// 7. Pipeline snapshot (item 5)
const pr = H.pipelineRows([{ ID: 7, Company: 'Maple Data', Role: 'BI Analyst', Market: 'UK', Track: 'BA', Status: 'Shortlisted', 'Applied Date': '', 'Outreach Date': '', 'Fit Score': 88, Tier: 'A',
  'Posted Date': D - 2, 'Job Link': 'https://maple.example/jobs/7', 'Apply Link': '', 'LinkedIn URL': '' }], { 7: 'Expired' });
ok(pr.length === 1 && pr[0].status === 'Expired' && pr[0].posted === '2026-12-01' && pr[0].fit === 88 && 'outreach' in pr[0] && 'linkedin_link' in pr[0], 'pipeline.json rows: id, status (this run\'s Expired), posted date, fit, links');
ok(/pipeline_\$\{CFG\.today\}\.json/.test(read('picks_file.js')), 'Picks File writes pipeline_<date>.json');

// 8. workflow branches and the local server
const wf = JSON.parse(fs.readFileSync(new URL('../workflow/job_search_agent.json', import.meta.url), 'utf8')); { const l = JSON.parse(fs.readFileSync(new URL('../workflow/job_search_agent_links.json', import.meta.url), 'utf8')); wf.nodes.push(...l.nodes); Object.assign(wf.connections, l.connections); }   // item 24b: the local links workflow
const N = n => wf.nodes.find(x => x.name === n), to = (a, b) => ((wf.connections[a] || {}).main || []).flat().some(c => c.node === b);
ok(N('Followups Due Link').parameters.path === 'followups-due-data' && N('Followups Config') && !N('Followups Reply Data').parameters.jsCode.includes('PATCH')
  && !wf.nodes.some(n => /^Followups/.test(n.name) && n.parameters.method && n.parameters.method !== 'GET'), 'Follow-ups due: webhook, its own Config, read only (GET requests only)');
ok(N('Log Outreach Link').parameters.path === 'log-outreach-data' && N('Log Config') && to('Write Log Cells', 'Log Append?') && to('Append Log Row', 'Log Settle')
  && N('Log Settle').parameters.amount === 5 && to('Log Settle', 'Log Read Pipeline') && to('Log Read Outreach', 'Log Reply Data') && /rows\/add/.test(N('Append Log Row').parameters.url),
  'Log outreach: cell writes, one row added, a 5 s settle and a read-back of both tables');
ok(/'Followups Config', 'Log Config'/.test(read('_helpers.js')), 'both branches read their own Config copy');
process.env.REFRESH_NOTES_TOKEN_FILE = new URL('./build/fake_token_1203eve', import.meta.url).pathname;
fs.mkdirSync(new URL('./build/', import.meta.url), { recursive: true }); fs.writeFileSync(process.env.REFRESH_NOTES_TOKEN_FILE, 'tok');
const srv = await import('../tools/refresh_notes_server.mjs');
const fake = body => async () => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });
const [c1, page] = await srv.handleFollowups(new URL('http://localhost/followups-due?date=2026-12-03'), fake({ done: true, due: fp4.due, none: fp4.none, pending: fp4.pending }));
ok(c1 === 200 && /^done\n\nA\) Due follow-ups by 2026-12-03 \(connected contacts only, one follow-up per contact\): 1/.test(page) && /LinkedIn: connected/.test(page) && /Pending, no follow-up/.test(page) && /B\) No outreach yet .*: 1/.test(page) && page.includes(n0.search), 'the Follow-ups due page: A and B, with drafts and links');
const [c2] = await srv.handleLog(new URL('http://localhost/log-outreach?date=2026-12-03&pid=104&type=Fax&sent_as=invitation'), fake({}));
const [c3, lpg] = await srv.handleLog(new URL('http://localhost/log-outreach?date=2026-12-03&pid=104&type=Alumni%20referral&name=Jo&sent_as=invitation'),
  fake({ done: true, write: true, results: a1.results, added: 'Outreach row 9', cells: 1, write_errors: [] }));
ok(c2 === 400 && c3 === 200 && /^done/.test(lpg) && /Added as Outreach row 9/.test(lpg), 'the Log outreach page: a bad type is refused; a logged row is named');

// 9. Weekly KPIs split in the template (item 11)
const kpi = execFileSync('python3', ['-c', `import openpyxl;wb=openpyxl.load_workbook('sample-data/job_search_tracker_template.xlsx');k=wb['Weekly KPIs'];d=wb['Dashboard'];print('|'.join(str(x) for x in [k['E1'].value,k['K1'].value,k['L1'].value,k['M1'].value,k['F2'].value,k['L2'].value,d['L17'].value,d['N16'].value,d['N17'].value]))`],
  { cwd: new URL('..', import.meta.url).pathname }).toString().trim().split('|');
ok(kpi[0] === 'Target Application Notes' && kpi[1] === 'Target Referral Asks' && kpi[2] === 'Actual Referral Asks' && kpi[3] === 'Follow-ups' && /"<>Alumni\*",OutreachTbl\[Type\],"<>Follow-up"/.test(kpi[4])
  && /"Alumni\*"/.test(kpi[5]) && kpi[6] === 'Application notes' && kpi[7] === 'Referral asks' && kpi[8] === 'Follow-ups', 'template: Weekly KPIs split by Outreach Type and the Dashboard THIS WEEK block');
ok(/^score-v(4[5-9]|[5-9][0-9])$/.test(C.prompt_versions.score) && /^outreach-v(2[2-9]|[3-9][0-9])$/.test(C.prompt_versions.outreach), 'prompt versions bumped');

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
