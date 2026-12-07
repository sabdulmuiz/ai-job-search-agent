// Checks the 4 Dec 2026 planner fix request (10:11 fix task) outside n8n, on made-up companies: no "UK sponsor licence lost"
// for a non-UK company (item a), why no top-up round ran (b), planner skips and older rows against today's title rules (c),
// the inbox matching a company by its key without company words (d), LinkedIn accepts matched by full name (e), and the open
// check's own-board route for rows LinkedIn could not read (g).
// Usage: node test/check_rules_20.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-04T05:30:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const many = a => ({ first: () => ({ json: a[0] || {} }), all: () => a.map(j => ({ json: j })) });
const $now = { toFormat: () => '2026-12-04', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const FixedDate = class extends Date { static now() { return NOW; } };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'test' }, $now, () => one({}), FixedDate)[0].json;
const H = new Function('$', read('_helpers.js') + '\n' + read('_careers.js') + '\n' + read('_sources.js') + '\n' + read('_inbox.js') +
  '\nreturn { pickWhy, inboxMatch, liSocial, liSocialMatch, ibTable, xlDate, contactTeamWhy, contactRank, writeDay };')(n => one(n === 'Config' ? C : {}));
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };

// ---- a: the licence-lost check only for UK companies ----
{
  const match = { register: { source: 'file', date: '2026-12-03', rows: 2 }, cache: { status: {}, brand: {}, sw: {} }, by_company: {
    'dutchship': { company: 'Dutchship', uk: false, status: 'No', why: 'not on the register', legal: '', candidates: [] },
    'londonbridge analytics': { company: 'Londonbridge Analytics', uk: true, status: 'No', why: 'not on the register', legal: '', candidates: [] } } };
  const targets = [{ Company: 'Dutchship', Market: 'Netherlands', 'Hires Expats / Sponsors?': 'Yes' }, { Company: 'Londonbridge Analytics', Market: 'UK', 'Hires Expats / Sponsors?': 'Yes' }];
  const code = read('sponsor_finish.js').replace('//@helpers', () => read('_helpers.js'));
  let out = null;
  try { out = new Function('$', code)(n => n === 'Config' ? one(C) : n === 'Sponsor Match' ? one(match) : n === 'Read Target Companies' ? many(targets) : n === 'CH Pick' ? (() => { throw new Error('not run'); })() : one({}))[0].json; }
  catch (e) { console.log('sponsor_finish error: ' + e.message); }
  const lost = out ? out.holds.filter(h => /licence lost/.test(h.reason)).map(h => h.company) : [];
  ok(!!out && lost.length === 1 && lost[0] === 'Londonbridge Analytics', `a: "UK sponsor licence lost" only for the UK company, never for a Netherlands one (${lost.join(', ')})`);
}

// ---- b: the reason no top-up round ran ----
const intake = read('intake.js');
ok(/topup_why = `no deferred companies left/.test(intake) && /no top-up round' \+ \(t\.topup_why \? ': ' \+ t\.topup_why/.test(read('build_run_output.js')), 'b: Intake records why no top-up round ran and the (daily picks) line says it');

// ---- f: a Job Link on a row the job sources added is the agent's, not yours ----
ok(/added by the agent from \(discovery\|job sources\)/.test(intake), 'f: Intake treats the Job Link of a Target Companies row "Added by the agent from job sources" as the agent\'s (not pinned)');

// ---- c: planner skips and today's title rules ----
const today = H.xlDate('2026-12-04');
const pr = { status: 'Shortlisted', applied: '', tier: 'A', fit: 92, posted: today - 1, market: 'UAE', role: 'Junior Business Analyst', track: 'BA', company: 'Harbor Analytics' };
ok(H.pickWhy(pr, today) === '', 'c: a normal row is still a pick');
ok(H.pickWhy({ ...pr, notes: 'Tools named: SQL.\nNot a pick 2026-12-03 (planner): client-site BA for an unnamed bank.' }, today) === 'not a pick', 'c: the planner\'s "Not a pick <date> (planner): ..." keeps a row out of the candidates');
ok(H.pickWhy({ ...pr, role: 'Graduate Associate - Technical Consultant 2027', track: 'STRAT' }, today) === 'excluded title', 'c: an older row whose title today\'s rules exclude (graduate associate, intake year) is no candidate');
ok(H.pickWhy({ ...pr, role: 'BI Analyst' }, today) === 'excluded title' && H.pickWhy({ ...pr, role: 'BI Analyst', notes: 'Excluded title (bi analyst): your own Job Link, kept.' }, today) === '', 'c: a BI title is out, unless it is your own Job Link');
ok(H.pickWhy({ ...pr, role: 'GTM Engineer', track: 'GTM' }, today) === '', 'c: GTM Engineer (engineer_titles_ok) stays a candidate');

// ---- d: inbox, company key without company words ----
{
  const row = o => ({ get: k => o[k] });
  const umg = row({ ID: '201', Company: 'Harbourline Records Group UK', Role: 'Data Analyst', Status: 'Shortlisted', Notes: '' });
  const ctx = { companies: new Map([['harbourline records group uk', { name: 'Harbourline Records Group UK', rows: [umg] }]]), domains: new Map(), contacts: new Map() };
  const msg = { id: 'm1', receivedDateTime: '2026-12-03T10:00:00Z', from: { emailAddress: { address: 'no-reply@myworkday.com', name: 'Careers' } },
    subject: 'Thank you for applying', body: { content: 'Thank you for applying to Harbourline Records. We have received your application for the Data Analyst role.' } };
  const m = H.inboxMatch(msg, ctx);
  ok(m.pid === '201', `d: "Harbourline Records" in the email matches the Pipeline company "Harbourline Records Group UK" (${m.why || 'pid ' + m.pid})`);
}

// ---- e: LinkedIn accepts by full name ----
{
  const head = ['Name', 'Company', 'Their Role', 'Type', 'Market', 'Channel', 'Date Sent', 'Replied?', 'Reply Date', 'Notes', 'Linked Pipeline ID'];
  const outV = [head, ['Sam Holloway', 'Fieldstone Partners', 'Analyst', 'Note', 'UK', 'LinkedIn', 46359, '', '', '', 158],
    ['Sam Patel', 'Rivergate', 'Manager', 'Note', 'UK', 'LinkedIn', 46358, '', '', '', 150],
    ['Mai Lan (Kim) Tran', 'Bluebird Cards', 'Lead', 'Alumni referral', 'UK', 'LinkedIn', 46359, '', '', '', 231],
    ['Kamila Novakova', 'Bluebird Cards', 'Manager', 'Note', 'UK', 'LinkedIn', 46359, '', '', '', 231]];
  const outr = H.ibTable({ address: 'Outreach!A1:K5', values: outV });
  const mail = (name, subj) => ({ id: 'x' + subj, receivedDateTime: '2026-12-03T15:00:00Z', from: { emailAddress: { address: 'invitations@linkedin.com', name } }, subject: subj, body: { content: '' } });
  const m1 = H.liSocialMatch(mail('Sam Holloway via LinkedIn', 'Sam accepted your invitation'), outr);
  ok(m1.pid === '158', `e: "Sam accepted" from "Sam Holloway via LinkedIn" matches Sam Holloway, not Sam Patel (${m1.why || m1.pid})`);
  const m2 = H.liSocialMatch(mail('Kim Tran via LinkedIn', 'Kim accepted your invitation'), outr);
  ok(m2.pid === '231' && m2.name === 'Kim Tran', `e: "Kim Tran" matches "Mai Lan (Kim) Tran" by every word of the name (${m2.why || m2.pid})`);
  const m3 = H.liSocialMatch(mail('LinkedIn', 'Kamila accepted your invitation'), outr);
  ok(m3.pid === '231', `e: a first name alone matches when one Outreach row has it (${m3.why || m3.pid})`);
  const dg = { id: 'dg', receivedDateTime: '2026-12-03T16:38:00Z', from: { emailAddress: { address: 'messaging-digest-noreply@linkedin.com', name: 'Mai Lan (Kim) Tran via LinkedIn' } }, subject: 'Mai Lan (Kim) just messaged you', body: { content: '' } };
  const m5 = H.liSocialMatch(dg, outr);
  ok(m5.type === 'reply' && m5.pid === '231', `e: LinkedIn's messaging digest ("Mai Lan (Kim) just messaged you") is read and matched by the full name (${m5.why || m5.pid})`);
  const m4 = H.liSocialMatch(mail('LinkedIn', 'Sam accepted your invitation'), outr);
  ok(!m4.pid && /not in Outreach|rows named/.test(m4.why), `e: a first name two rows share changes nothing (${m4.why})`);
}

// ---- g: the open check's own-board route ----
await (async () => {
  const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
  const C2 = { ...C, open_check: { ...C.open_check, pause_ms: 0, linkedin_gap_s: 0 } };
  const code = read('sources_linkedin.js').replace('//@helpers', () => read('_helpers.js')).replace('//@careers', () => read('_careers.js')).replace('//@sources', () => read('_sources.js'));
  const rows = [
    { ID: 1, Company: 'Northwind Retail', Role: 'Data Analyst', Status: 'Shortlisted', Tier: 'A', 'Fit Score': 90, Market: 'UK', 'Next Action': 'APPLY TODAY (1): Apply', 'Job Link': 'https://www.linkedin.com/jobs/view/111/' },
    { ID: 2, Company: 'Fabrikam', Role: 'Business Analyst', Status: 'Shortlisted', Tier: 'B', 'Fit Score': 70, Market: 'UK', 'Next Action': 'Apply', 'Job Link': 'https://www.linkedin.com/jobs/view/222/' },
    { ID: 3, Company: 'Contoso', Role: 'Revenue Analyst', Status: 'Shortlisted', Tier: 'A', 'Fit Score': 90, Market: 'UK', 'Next Action': 'APPLY TODAY (2): Apply', 'Job Link': 'https://www.linkedin.com/jobs/view/333/' }];
  const targets = [{ Company: 'Contoso', 'Careers Page': 'https://careers.contoso.example/jobs' }];
  const board = { board_titles: { 'northwind retail': [{ title: 'Data Analyst' }], 'fabrikam': [{ title: 'Business Analyst' }] } };
  const plan = { li: { search_left: 0, job_left: 0, stopped: '2026-12-04: search page: blocked (HTTP 429)', last_ms: 0 }, state: { open_checked: {} } };
  const helpersObj = { httpRequest: async o => ({ statusCode: 200, body: '<html><body><h2>Revenue Analyst</h2> Apply now</body></html>', headers: {} }) };
  let oc = null;
  try {
    const res = await new AsyncFn('$', '$input', code).call({ helpers: helpersObj },
      n => n === 'Config' ? one(C2) : n === 'Plan Sources' ? one({ plan }) : n === 'Read Pipeline' ? many(rows) : n === 'Read Target Companies' ? many(targets) : n === 'Board Check' ? one(board) : one({}),
      { first: () => ({ json: { merged: [] } }) });
    oc = res[0].json.open_check;
  } catch (e) { console.log('open check error: ' + e.message); }
  ok(!!oc && oc.routes.board === 2, `g: LinkedIn stopped: two rows confirmed open on their own board in today's board check, a pick and a non-pick (routes ${JSON.stringify(oc && oc.routes)})`);
  ok(!!oc && oc.routes.careers_page === 1, 'g: a pick with no board and no company link: its Careers Page in Target Companies lists the title (careers page 1)');
  ok(!!oc && !oc.not_checked.some(x => ['1', '2', '3'].includes(String(x.id))), 'g: none of the three is left "not checked"');
})();

// ---- 5.1: contact relevance ----
ok(!!H.contactTeamWhy('Focal Engineer (Cloud) at Telent', 'Business Intelligence Analyst', 'BA'), '5.1: a Cloud Engineer is never the contact for a Business Intelligence Analyst role');
ok(!!H.contactTeamWhy('HR Business Partner', 'Data Analyst', 'BA') && !!H.contactTeamWhy('Senior Legal Counsel', 'Sales Operations Analyst', 'GTM') && !!H.contactTeamWhy('Finance Director', 'Business Analyst', 'BA'),
  '5.1: HR outside recruiting, legal and finance titles are never the contact for an analyst role');
ok(H.contactTeamWhy('Talent Acquisition Partner', 'Data Analyst', 'BA') === '' && H.contactTeamWhy('Head of Analytics', 'Data Analyst', 'BA') === '', '5.1: a recruiter and the role\'s own team pass');
ok(H.contactTeamWhy('Sales Engineer, Revenue Operations', 'GTM Engineer', 'GTM') === '', '5.1: an engineer may be the contact for a GTM Engineer role (the role\'s title names it)');
ok(H.contactRank('Head of Analytics', 'Data Analyst', 'BA') === 1 && H.contactRank('Talent Partner', 'Data Analyst', 'BA') === 2 && H.contactRank('Strategy Manager', 'Data Analyst', 'BA') === 3,
  '5.1: rank: own team 1, recruiter 2, a team that works with it (fallback) 3');
{
  const code = read('alumni_rows.js').replace('//@helpers', () => read('_helpers.js'));
  const C3 = { ...C, alumni: { ...C.alumni, schools: [{ name: 'Example University', match: ['Example University'], not: [], markets: [] }] } };
  const searches = [{ company: 'Tellux Services', market: 'UK', pipeline_id: 169, role: 'Business Intelligence Analyst', track: 'BA' }];
  const res = [{ organic: [
    { title: 'Jamie Field - Focal Engineer (Cloud) - Tellux Services | LinkedIn', link: 'https://uk.linkedin.com/in/jamie-field', snippet: 'London, United Kingdom · Focal Engineer at Tellux Services. Education: Example University.' },
    { title: 'Priya Moss - Strategy Manager - Tellux Services | LinkedIn', link: 'https://uk.linkedin.com/in/priya-moss', snippet: 'London, United Kingdom · Strategy Manager at Tellux Services. Education: Example University.' },
    { title: 'Omar Lake - Head of Analytics - Tellux Services | LinkedIn', link: 'https://uk.linkedin.com/in/omar-lake', snippet: 'Manchester, United Kingdom · Head of Analytics at Tellux Services. Education: Example University.' } ] }];
  let out = null;
  try { out = new Function('$', code)(n => n === 'Config' ? one(C3) : n === 'Alumni Searches' ? many(searches) : n === 'Serper Alumni' ? many(res) : n === 'Build Run Output' ? one({ out_follow: '' }) : n === 'Read Outreach' ? many([]) : one({}))[0].json; }
  catch (e) { console.log('alumni_rows error: ' + e.message); }
  const o = out && out.outreach[0];
  ok(!!o && o.Name === 'Omar Lake', `5.1: alumni: the alum in the role's own function (Head of Analytics) is picked, not the Cloud Engineer listed first (${o && o.Name})`);
  const res2 = [{ organic: [res[0].organic[0]] }];
  let out2 = null;
  try { out2 = new Function('$', code)(n => n === 'Config' ? one(C3) : n === 'Alumni Searches' ? many(searches) : n === 'Serper Alumni' ? many(res2) : n === 'Build Run Output' ? one({ out_follow: '' }) : n === 'Read Outreach' ? many([]) : one({}))[0].json; } catch (e) { console.log('alumni_rows error: ' + e.message); }
  ok(!!out2 && !out2.outreach.length && /^No alumni found relevant to the role/.test((out2.holds[0] || {}).reason || ''), '5.1: alumni: only an unrelated alum = no row, Holds "No alumni found relevant to the role ..."');
}
ok(/alumFn\(r\.Role, r\.Track\)/.test(read('build_run_output.js')), '5.1: the alumni search adds the role\'s function words');

// ---- 5.2: links opened with an older pack date write today's date ----
ok(C.today === '2026-12-04' && H.writeDay('2026-12-03') === '2026-12-04' && H.writeDay('2026-12-04') === '2026-12-04', '5.2: an older pack date writes today\'s date (local time)');
ok(/markAppliedPlan\(pipe, S\.ids \|\| \[\], writeDay\(S\.date\)\)/.test(read('applied_match.js')) && /date: writeDay\(S\.q\.date\)/.test(read('log_match.js')) && /sentDate: writeDay\(S\.date\)/.test(read('mark_match.js')),
  '5.2: Mark applied, Log outreach and Mark sent write today\'s date; the link\'s date only finds the pack files');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
