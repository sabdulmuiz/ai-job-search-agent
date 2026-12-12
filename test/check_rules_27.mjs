// Checks the 7 Dec 2026 fix request, outside n8n, on made-up rows and names: a Senior, Lead or Manager title is never offered to
// the planner's fill (shortlisted.json fill_ok false, item 1), and "relocation ... based on client project requirements" is a client
// placement (item 2).
// Usage: node test/check_rules_27.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-07T05:00:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => '2026-12-07', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.uk_job_code = { ...C.uk_job_code, enabled: false };   // these rows test the other pick rules; test/check_uk_job_code.mjs covers the UK job code check
C.started_ms = NOW; C.today = '2026-12-07';
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const H = new Function('$', read('_helpers.js') + `
return { shortlistedRows, clientPlacement };`)(n => { if (n === 'Config') return one(C); throw new Error('x'); });

// ---- item 1: senior titles are not fills ----
const prow = (id, role, notes = 'Tools named: SQL.') => ({ ID: id, Company: 'Brindlecove', Role: role, Market: 'UK', Status: 'Shortlisted', 'Job Link': 'https://boards.greenhouse.io/brindlecove/jobs/' + id, Notes: notes, 'Next Action': '' });
const sl = H.shortlistedRows([prow(701, 'Senior Revenue Operations Manager'), prow(702, 'Revenue Operations Manager, Revenue Growth'), prow(703, 'Senior Data Analyst'),
  prow(704, 'Revenue Operations Lead'), prow(705, 'Data Analyst'), prow(706, 'Key Account Manager'), prow(707, 'Lead Generation Analyst'),
  prow(708, 'Senior Data Analyst', 'Not a pick 2026-12-06 (planner): too senior.'), prow(709, 'Sr. Business Analyst'), prow(710, 'Senior Business Analyst', 'Excluded: senior title. Your own Job Link, kept.')]);
const by = id => sl.find(r => r.id === id);
ok([701, 702, 703, 704, 709].every(id => by(id).fill_ok === false && /^Senior title \(\w+\): not a fill \(senior rule\)$/.test(by(id).not_pick)),
  'item 1: Senior / Manager / Lead / Sr. titles get fill_ok false with the senior-rule reason: ' + [701, 702, 703, 704, 709].map(id => by(id).not_pick).join(' | '));
ok([705, 706, 707].every(id => by(id).fill_ok === true && !('not_pick' in by(id))), 'item 1: Data Analyst, Key Account Manager and "Lead Generation" stay fill_ok true');
ok(by(708).fill_ok === false && /too senior/.test(by(708).not_pick), 'item 1: an existing "Not a pick" line keeps its own reason');
ok(by(710).fill_ok === true, 'item 1: your own Job Link is not taken out of the fill by the senior rule');

// ---- item 2: client placement wording ----
ok(!!H.clientPlacement('Candidates should be currently based in the UK and open to relocation within the UK based on client project requirements.'),
  'item 2: "open to relocation within the UK based on client project requirements" is a client placement (Tier B at most, never a pick)');
ok(!!H.clientPlacement('You must be willing to relocate depending on client needs.'), 'item 2: "relocate depending on client needs" counts');
ok(H.clientPlacement('Relocation support is available. You will work on client projects across EMEA.') === '', 'item 2: relocation support and client projects in other sentences are not a placement');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
