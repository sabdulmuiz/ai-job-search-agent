// Checks the 6 Dec 2026 evening build, Part A, outside n8n, on made-up rows and names: the Log outreach link never writes
// Follow-up Sent for a second call about a first contact (item 1), a planner skip sticks in the planner's fill list (item 3), one
// person on two Outreach rows matches the row with the latest Date Sent (item 4), and "Staff" is a senior title (item 5).
// Usage: node test/check_rules_24.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-06T14:00:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => '2026-12-06', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.uk_job_code = { ...C.uk_job_code, enabled: false };   // these rows test the other pick rules; test/check_uk_job_code.mjs covers the UK job code check
C.started_ms = NOW; C.today = '2026-12-06'; C.dry_run = false; C.write_enabled = true; C.inbox = { ...C.inbox, write: true };
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const H = new Function('$', read('_helpers.js') + '\n' + read('_inbox.js') + `
return { xlDate, ibTable, logOutreachPlan, followupsPlan, liSocialMatch, shortlistedRows, pickWhy, fitAdjust };`)(n => { if (n === 'Config') return one(C); throw new Error('x'); });

// ---- item 1: Log outreach ----
const D4 = H.xlDate('2026-12-04');
const PH = ['ID', 'Company', 'Role', 'Market', 'Track', 'Applied Date', 'Outreach Date', 'Status', 'Notes'];
const pipe = H.ibTable({ address: 'Pipeline!A1:I3', values: [PH,
  [501, 'Copperleaf Data', 'Revenue Operations Analyst', 'UK', 'GTM', D4 - 1, D4, 'Outreach Sent', ''],
  [502, 'Marlow Freight', 'Data Analyst', 'UK', 'BA', D4 - 1, D4, 'Outreach Sent', '']] });
const OH = ['Name', 'Company', 'Their Role', 'Type', 'Market', 'Channel', 'Date Sent', 'Replied?', 'Reply Date', 'Follow-up Due', 'Linked Pipeline ID', 'Outcome', 'Notes', 'LinkedIn Profile', 'LinkedIn Note (draft)', 'Follow-up Sent', 'Follow-up (draft)', 'Next Follow-up'];
const outr = H.ibTable({ address: 'Outreach!A1:R3', values: [OH,
  ['Tess Okafor', 'Copperleaf Data', 'Partner Manager', 'Alumni referral', 'UK', 'LinkedIn', D4, '', '', '', 501, '', 'Alumni referral, 2026-12-04, invitation', 'https://www.linkedin.com/in/tess-okafor-test', '', '', '', ''],
  ['Ravi Brandt', 'Marlow Freight', 'Analytics Lead', 'Note', 'UK', 'LinkedIn', D4, '', '', '', 502, '', 'Note, 2026-12-04, invitation\nLinkedIn accepted 2026-12-05', 'https://www.linkedin.com/in/ravi-brandt-test', '', '', '', '']] });
const lp = q => H.logOutreachPlan(pipe, outr, { date: '2026-12-04', sent_as: 'invitation', ...q });
const fuCell = p => p.cells.find(c => c.sheet === 'Outreach' && /^P\d/.test(c.address));
// the 4 Dec case: the same invitation logged twice, 17 s apart
const a2 = lp({ pid: '501', type: 'Alumni referral', name: 'Tess Okafor', profile: 'https://www.linkedin.com/in/tess-okafor-test' });
ok(!a2.append && !a2.cells.length && /already logged/.test(a2.results.join(' ')), 'item 1: an Alumni referral logged again for a row already sent: nothing written (was Follow-up Sent): ' + a2.results.join(' | '));
const n2 = lp({ pid: '502', type: 'Note', name: 'Ravi Brandt', profile: 'https://www.linkedin.com/in/ravi-brandt-test' });
ok(!n2.append && !n2.cells.length && /not a follow-up/.test(n2.results.join(' ')), 'item 1: a Note logged again for a row already sent: nothing written');
const f0 = lp({ pid: '502', type: 'Follow-up', profile: 'https://www.linkedin.com/in/ravi-brandt-test', sent_as: 'message' });
ok(!f0.cells.length && /later day/.test(f0.results.join(' ')), 'item 1: a Follow-up on the same day as the first contact: nothing written');
const f1 = lp({ pid: '502', type: 'Follow-up', profile: 'https://www.linkedin.com/in/ravi-brandt-test', date: '2026-12-14', sent_as: 'invitation' });
ok(!f1.cells.length && /invitation is the first contact/.test(f1.results.join(' ')), 'item 1: a "follow-up" sent as an invitation: nothing written');
const f2 = lp({ pid: '502', type: 'Follow-up', profile: 'https://www.linkedin.com/in/ravi-brandt-test', date: '2026-12-14', sent_as: 'message' });
ok(fuCell(f2) && String(fuCell(f2).values[0][0]) === String(H.xlDate('2026-12-14')) && !f2.results.some(x => /^early/.test(x)),
  'item 1: a real follow-up (a message, 9 days after the acceptance) writes Follow-up Sent, with no early warning');
const f3 = lp({ pid: '502', type: 'Follow-up', profile: 'https://www.linkedin.com/in/ravi-brandt-test', date: '2026-12-07', sent_as: 'message' });
ok(fuCell(f3) && f3.results.some(x => /^early: the follow-up queue has it due 2026-12-14 \(accepted 2026-12-05\)/.test(x)),
  'item 1: a follow-up 2 days after the acceptance is logged with "early: ... due 2026-12-14": ' + f3.results.join(' | '));
// the queue: an invitation nobody accepted is pending, never due; an accepted one is due 7 days after the acceptance, on a weekday
const q = H.followupsPlan(pipe, outr, '2026-12-11'), q2 = H.followupsPlan(pipe, outr, '2026-12-14');
ok(q.pending.some(x => x.pid === '501') && !q.due.length && q2.due.length === 1 && q2.due[0].pid === '502' && q2.due[0].due === '2026-12-14',
  'item 1: the queue holds Ravi until 7 days after the acceptance (Sat 12 Dec moves to Mon 14 Dec); Tess (no acceptance) stays pending');

// ---- item 3: a planner skip sticks ----
const prow = (id, notes) => ({ ID: id, Company: 'Sablewood', Role: 'Junior Business Analyst', Market: 'UK', Status: 'Shortlisted', 'Job Link': 'https://boards.greenhouse.io/sablewood/jobs/' + id, Notes: notes, 'Next Action': '' });
const sl = H.shortlistedRows([prow(601, 'Tools named: SQL.\nNot a pick 2026-12-03 (planner): client-site role for an unnamed bank.\nNot a pick 2026-12-04 (planner): same as 3 Dec.'), prow(602, 'Tools named: SQL.')]);
ok(sl[0].fill_ok === false && /^Not a pick 2026-12-04 \(planner\): same as 3 Dec\.$/.test(sl[0].not_pick) && sl[1].fill_ok === true && !('not_pick' in sl[1]),
  'item 3: shortlisted.json gives a planner-skipped row fill_ok false and the latest skip line; other rows fill_ok true');
const pr = o => ({ status: 'Shortlisted', applied: '', tier: 'A', fit: 92, market: 'UK', sponsor: 'yes', track: 'BA', company: 'Sablewood', role: 'Junior Business Analyst', notes: '', posted: 46361, ...o });
ok(H.pickWhy(pr({ notes: 'Tools named: SQL.\nNot a pick 2026-12-03 (planner): client-site role.' }), 46362) === 'not a pick' && H.pickWhy(pr({}), 46362) === '',
  'item 3: and it is never a candidate (pickWhy "not a pick")');

// ---- item 4: one person on two Outreach rows (made-up names) ----
{
  const head = ['Name', 'Company', 'Their Role', 'Type', 'Market', 'Channel', 'Date Sent', 'Replied?', 'Reply Date', 'Notes', 'Linked Pipeline ID', 'LinkedIn Profile'];
  const o = H.ibTable({ address: 'Outreach!A1:L3', values: [head,
    ['Mai Lan (Kim) Tran', 'Bluefinch Card', 'Partner Manager', 'Alumni referral', 'UK', 'LinkedIn', 46359, '', '', 'Alumni referral, 2026-12-03, invitation', 715, ''],
    ['Mai Lan (Kim) Tran', 'Bluefinch Card', 'Partner Manager', 'Note', 'UK', 'LinkedIn', 46360, '', '', 'Note, 2026-12-03, message', 731, 'https://www.linkedin.com/in/ACoAAtest']] });
  const mail = (from, name, subj) => ({ id: 'm' + subj, receivedDateTime: '2026-12-03T16:38:00Z', from: { emailAddress: { address: from, name } }, subject: subj, body: { content: '' } });
  const m1 = H.liSocialMatch(mail('messaging-digest-noreply@linkedin.com', 'Mai Lan (Kim) Tran via LinkedIn', 'Mai Lan (Kim) just messaged you'), o);
  const m2 = H.liSocialMatch(mail('invitations@linkedin.com', 'LinkedIn', 'Mai Lan (Kim) accepted your invitation, explore their network'), o);
  ok(m1.type === 'reply' && m1.pid === '731' && m1.also.length === 1 && m1.also[0].pid === '715', `item 4: her message matches the row with the latest Date Sent (731) and names the other (715) (${m1.why || m1.pid})`);
  ok(m2.type === 'li_accepted' && m2.pid === '731' && m2.also.length === 1, `item 4: her acceptance too (${m2.why || m2.pid})`);
}

// ---- item 5: "Staff" is a senior title ----
const fa = title => H.fitAdjust({ title, text: 'You have experience with SQL.', market: 'UK', salary: '', nl_sponsor: null });
const st = fa('Staff Data Analyst'), sr = fa('Senior Data Analyst'), plain = fa('Data Analyst'), staffing = fa('Staffing Analyst');
ok(st.total === sr.total && st.total === C.fit_adjust.senior && /staff/i.test(st.note), 'item 5: "Staff Data Analyst" gets the same senior fit cut as "Senior" (' + st.total + ', ' + st.note + ')');
ok(plain.total === 0 && staffing.total === 0, 'item 5: "Data Analyst" and "Staffing Analyst" get no senior cut');
ok(/^score-v(4[89]|[5-9]\d)$/.test(C.prompt_versions.score), 'item 5: a scoring change: score-v48 (or later)');

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
