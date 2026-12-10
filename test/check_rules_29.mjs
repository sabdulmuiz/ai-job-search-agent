// Checks the 9 Dec 2026 fix run (planner requests) outside n8n, on made-up companies and people: "pa" yearly pay, two more
// agencies, shortlisted.json's pick number from this run only, and a contact whose employer only starts with the company's name.
// Usage: node test/check_rules_29.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-09T02:45:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => '2026-12-09', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.started_ms = NOW; C.today = '2026-12-09';
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const H = new Function('$', read('_helpers.js') + '\nreturn { payFmt, salaryOf, agencyWhy, shortlistedRows, contactCompanyWhy, worksAtNow };')(n => n === 'Config' ? one(C) : one({}));

// ---- 1. yearly pay written "pa", "p.a.", "PA" or "per annum", with or without a space ----
const pay = s => H.payFmt(H.salaryOf(s) || s, 'UK').text;
for (const [s, want] of [['Salary: £55,000pa plus benefits', '£55,000 per year'], ['£55,000pa', '£55,000 per year'], ['Salary £55,000 p.a.', '£55,000 per year'],
  ['Salary £45,000PA', '£45,000 per year'], ['Salary: £55,000 per annum', '£55,000 per year'], ['Salary: £50,000 - £55,000pa', '£50,000 to £55,000 per year'], ['£55kpa', '£55k per year']])
  ok(pay(s) === want, `"${s}" reads as ${JSON.stringify(pay(s))} (want ${want})`);
ok(H.payFmt('£55,000pa', 'UK').note === '', '"£55,000pa" is no longer "a bare figure with no period"');

// ---- 2. E-Solutions and Centre People Appointments are agencies (UK: held "Recruitment agency: employer unknown") ----
for (const n of ['E-Solutions', 'E-Solutions Ltd', 'Centre People Appointments', 'Centre People Appointments Limited']) ok(/recruitment agency/.test(H.agencyWhy(n, '', '')), `${n} is on the agency list`);
ok(/agW && job_market === 'UK'[^\n]*Recruitment agency: employer unknown/.test(read('filter_postings.js')) && /agW && market === 'UK'[^\n]*Recruitment agency: employer unknown/.test(read('intake.js')), 'a UK agency role is held in Filter Postings and role-first Intake');

// ---- 3. a pick number belongs to its own day: shortlisted.json reads the mark this run left, not yesterday's cell ----
const rows = [
  { ID: 276, Company: 'Northgate Consulting', Role: 'Associate Consultant', Market: 'UK', Status: 'Shortlisted', 'Job Link': 'https://www.linkedin.com/jobs/view/4400000276/', 'Next Action': 'APPLY TODAY (7): Apply with a tailored CV' },
  { ID: 277, Company: 'Brightwave', Role: 'Data Analyst', Market: 'UK', Status: 'Shortlisted', 'Job Link': 'https://boards.greenhouse.io/brightwave/jobs/1', 'Next Action': 'APPLY TODAY (3): Apply' },
  { ID: 278, Company: 'Harbour Labs', Role: 'Revenue Analyst', Market: 'UK', Status: 'Shortlisted', 'Job Link': 'https://jobs.ashbyhq.com/harbour/1', 'Next Action': 'Apply' }];
const next = new Map([['276', 'Apply with a tailored CV'], ['278', 'PICK (2): Apply']]);
const sl = H.shortlistedRows(rows, new Set(), next);
ok(sl[0].pick === 0, `a mark this run removed (yesterday's APPLY TODAY (7)) gives pick 0: ${sl[0].pick}`);
ok(sl[1].pick === 3, 'a mark this run left alone keeps its number (a later run the same day keeps the planner\'s marks)');
ok(sl[2].pick === 2, 'a mark this run gave is its number');
ok(H.shortlistedRows(rows)[0].pick === 7, 'without the run\'s marks the cell is read as before');
ok(/pick_next\.set\(String\(c\.id\), c\.next\)/.test(read('build_run_output.js')) && /shortlistedRows\([^\n]*, pick_next\)/.test(read('build_run_output.js')), 'Build Run Output passes this run\'s marks to shortlistedRows');

// ---- 5. the contact's current company must be the company itself (Wrenfield Data vs Wrenfield Data Sport) ----
const planetSport = { title: 'Angie Example - Head of Revenue Operations at Wrenfield Data Sport ...', subtitle: '', snippet: '' };
ok(/current company shown as "Wrenfield Data Sport/.test(H.contactCompanyWhy(planetSport, 'Wrenfield Data')), 'a contact at Wrenfield Data Sport is refused for Wrenfield Data: ' + H.contactCompanyWhy(planetSport, 'Wrenfield Data'));
ok(!H.worksAtNow({ title: 'Jo Example', subtitle: 'Recruiter · Wrenfield Data Sport' }, 'Wrenfield Data'), 'worksAtNow: a subtitle "Wrenfield Data Sport" is not Wrenfield Data (Hunter and alumni checks)');
ok(H.contactCompanyWhy({ title: 'Jo Example - Head of Revenue Operations at Wrenfield Data' }, 'Wrenfield Data') === '', 'a contact at Wrenfield Data passes');
ok(H.contactCompanyWhy({ title: 'Jo Example - Analyst at Corvid Group' }, 'Corvid Group Ltd') === '' && H.contactCompanyWhy({ title: 'Jo Example - Analyst at Harbour Labs Ltd' }, 'Harbour Labs') === '', 'legal suffixes either way still pass');
ok(H.contactCompanyWhy({ title: 'Jo Example - Analyst at Harbour Labs UK | Ex-Brightwave' }, 'Harbour Labs') === '', 'a place word and a tagline after a bar still pass');
ok(H.worksAtNow({ title: 'Jo Example', subtitle: 'Sales Lead · Harbour Labs Limited' }, 'Harbour Labs'), 'worksAtNow: "Harbour Labs Limited" is Harbour Labs');

console.log(fails ? `FAILED (${fails})` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
