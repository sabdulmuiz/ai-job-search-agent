// Checks the 3 Dec 2026 planner request (10:11 fix run) outside n8n, on made-up companies and texts: years of quota sales as an
// experience gap (b), a posting that places you with a client (c), graduate and intake-year titles (d), offsite sentences in the
// on-site parser (g), the morning run renumbering old marks (h), agencies out of the open check's pick group (i), the top-up
// margin (j, config), the open check's reason for picks with no company link (f, source text) and closed rows in the inbox
// matcher ("already recorded"). Usage: node test/check_rules_13.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-03T05:30:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const many = a => ({ first: () => ({ json: a[0] || {} }), all: () => a.map(j => ({ json: j })) });
const $now = { toFormat: () => '2026-12-03', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.uk_job_code = { ...C.uk_job_code, enabled: true, new_entrant: true };   // the public copy ships the UK job code check off
C.today = '2026-12-03'; C.started_ms = NOW;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const XL = d => Math.round((Date.parse(d + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 864e5);
const dollar = nodes => n => { if (n === 'Config') return one(C); if (n in nodes) return many(nodes[n]); throw new Error('node not run: ' + n); };
const H = new Function('$', read('_helpers.js') + '\n' + read('_inbox.js') +
  '\nreturn { fitAdjust, clientPlacement, excludedTitle, onsiteElsewhere, dailyPicks, firstRunToday, openCheckQueue, pickMark, ibTable, inboxContext, inboxMatch };')(dollar({}));

ok(C.prompt_versions.score >= 'score-v43', 'config: score-v43 or later');

// ---- b: years of quota sales are an experience gap; sales operations years are not ----
const fa = (title, text) => H.fitAdjust({ title, text, market: 'UK', salary: '', nl_sponsor: null });
const ae = fa('Account Executive, Commercial', 'What we are looking for: at least 3 years of sales experience with a revenue quota, ideally selling security software.');
ok(ae.total === -10 && /quota sales experience/.test(ae.note), 'b: "at least 3 years of sales experience with a revenue quota" = -10 (quota sales experience): ' + ae.note);
ok(/quota sales experience/.test(fa('Account Executive Mid Market', 'Minimum 3 years selling software to commercial accounts with a record of hitting targets.').note), 'b: "3 years selling software" counts');
ok(fa('Revenue Operations Analyst', 'You have 3+ years of sales operations experience and strong Salesforce skills.').total === 0, 'b: "3+ years of sales operations experience" is not quota sales');
ok(fa('Business Analyst', 'Nice to have: 2 years of B2B sales experience.').total === 0, 'b: a nice-to-have sales line is not a gap');

// ---- c: placed with a client of the company ----
ok(/join a leading Investment Bank/.test(H.clientPlacement('You will join a leading Investment Bank\'s Global Markets Technology division as a Junior BA.')), 'c: "join a leading Investment Bank\'s ..." is a client placement');
ok(!!H.clientPlacement('We are recruiting on behalf of our client, a fintech in London.') && !!H.clientPlacement('The role is based at the client site in Reading.'), 'c: "on behalf of our client" and "at the client site" count');
ok(H.clientPlacement('Join a fast-growing team and help our clients grow revenue.') === '', 'c: talking about the company\'s own clients is not a placement');
const sg = read('score_gates.js');
ok(/clientPlacement\(p\.description(?:, s\.company)?\)/.test(sg) && /places you with a client of/.test(sg), 'c: Score & Gates keeps a client placement at Tier B at most, with a note');

// ---- d: graduate associate and intake-year titles ----
ok(!!H.excludedTitle('Graduate Associate - Technical Consultant 2027'), 'd: "Graduate Associate - Technical Consultant 2027" is excluded: ' + H.excludedTitle('Graduate Associate - Technical Consultant 2027'));
ok(H.excludedTitle('Technical Consultant 2027') === 'intake year 2027' && H.excludedTitle('Analyst, 2026/27 Intake') !== '', 'd: a future intake year in the title is excluded');
ok(H.excludedTitle('Business Analyst') === '' && H.excludedTitle('Excel 2016 Data Analyst') === '', 'd: ordinary titles and a past year stay');

// ---- g: offsites are not the job's location ----
ok(H.onsiteElsewhere('Annual team offsite: Each year, we bring your entire team together in a new location - past offsites have included Croatia, Italy and Cancun.') === null, 'g: an offsite sentence is not an on-site place');
const eg = H.onsiteElsewhere('This role is on-site in Cairo, Egypt, five days a week.');
ok(eg && /Cairo/.test(eg.place), 'g: a real on-site place is still read');

// ---- h: the morning run renumbers yesterday's final marks ----
const today = XL('2026-12-03');
const row = (id, fit, next, extra = {}) => ({ id, company: 'Co' + id, role: 'Business Analyst', track: 'BA', market: 'UK', tier: 'A', fit, status: 'Shortlisted', applied: '', sponsor: 'yes', posted: today - 1, added: today - 1, next, notes: '', has_text: true, uk_level: 'Likely RQF 6', uk_check: 'two checks 2026-12-12: 2431 / 2431 (two checks agree)', uk_code: '2431', uk_lane: 'Professional',  ...extra });
const rows = [row(1, 99, 'APPLY TODAY (4): Apply'), row(2, 98, 'APPLY TODAY (1): Apply'), row(3, 97, ''), row(4, 70, 'APPLY TODAY (2): Apply', { tier: 'B' })];
const first = H.dailyPicks(rows, today, true), later = H.dailyPicks(rows, today, false);
const ch = (res, id) => (res.changes.find(c => String(c.id) === String(id)) || {}).next;
ok(ch(first, 1) === 'PICK (1): Apply' && ch(first, 2) === 'PICK (2): Apply' && ch(first, 3) === 'PICK (3)', 'h: first run of the day: old APPLY TODAY marks become PICK with today\'s rank: ' + [1, 2, 3].map(i => ch(first, i)).join(' | '));
ok(ch(later, 1) === undefined && ch(later, 2) === undefined, 'h: a later run the same day keeps the planner\'s APPLY TODAY marks');
ok(ch(first, 4) === 'Apply', 'h: an old mark on a row that is no longer a candidate is removed');
const runs = [{ date: today - 1 + 0.3, mode: 'live' }, { date: today + 0.1, mode: 'stopped' }];
ok(H.firstRunToday(runs, today) === true && H.firstRunToday([...runs, { date: today + 0.32, mode: 'live' }], today) === false, 'h: firstRunToday reads today\'s live Runs rows only');

// ---- i: agencies are not in the open check's pick group ----
const P = (id, co, next) => ({ ID: id, Company: co, Role: 'Business Analyst', Status: 'Shortlisted', 'Applied Date': '', Tier: 'A', 'Fit Score': 95, Market: 'UAE', 'Posted Date': today - 1, 'Date Added': today - 1, 'Next Action': next, Notes: '', 'Job Link': 'https://www.linkedin.com/jobs/view/123/' });
const q = H.openCheckQueue([P(1, 'Swisslinx Asia', 'APPLY TODAY (1): Apply'), P(2, 'Wave Visas Immigration Consultants in Delhi', ''), P(3, 'Brightdune', '')], {}, today);
const g = id => q.find(x => x.id === String(id)).group;
ok(g(1) === 2 && g(2) === 2 && g(3) === 1, 'i: an agency row with a mark and an agency candidate drop to the other-rows group: ' + [1, 2, 3].map(g).join(','));

// ---- j: top-up margin ----
ok(C.topup.safety === 1.25 && /exp < goal/.test(read('intake.js')), 'j: top-up rounds go on until the estimate reaches the need x 1.25 (estimate 24 of 23 no longer stops at one round)');

// ---- f: the reason for a pick with no company link names the missing free routes ----
ok(/no board for it in today's check/.test(read('sources_linkedin.js')) && /no Careers Page in Target Companies/.test(read('sources_linkedin.js')), 'f: the open check says why the own-board and careers-page routes did not apply');

// ---- inbox: an email about a closed row is "already recorded" ----
const pipe = H.ibTable({ address: 'Pipeline!A1:H2', values: [['ID', 'Company', 'Role', 'Applied Date', 'Status', 'Outreach Date', 'Next Action', 'Notes'], [119, 'Frogline', 'Deal Desk Specialist', 46350, 'Rejected', '', '', '']] });
const outr = H.ibTable({ address: 'Outreach!A1:C1', values: [['Name', 'Company', 'Email']] });
const targ = H.ibTable({ address: 'Target Companies!A1:D2', values: [['Company', 'Website Domain', 'Status', 'Notes'], ['Frogline', 'frogline.com', 'Parked', '']] });
const m = H.inboxMatch({ id: 'x', from: { emailAddress: { address: 'no-reply@frogline.com', name: 'no-reply' } }, subject: 'Thank you from Frogline', receivedDateTime: '2026-12-02T08:00:00Z',
  body: { content: 'Unfortunately we will not be moving forward with your application for the Deal Desk Specialist role.' } }, H.inboxContext(pipe, outr, targ));
ok(m.already === true && /already recorded: Pipeline 119 is Rejected/.test(m.why), 'inbox: a rejection for a row already Rejected is "already recorded": ' + m.why);
ok(/already_recorded/.test(read('inbox_match.js')) && /!m\.already/.test(read('inbox_match.js')), 'inbox: already-recorded emails are listed apart from not matched');

console.log(fails ? `FAILED (${fails})` : 'PASSED');
process.exit(fails ? 1 : 0);
