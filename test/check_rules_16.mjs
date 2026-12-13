// 3 Dec 2026 evening (Riverbend Logistics, Outreach 83): a found contact must be shown at the role's company now.
// Usage: node test/check_rules_16.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { contactCheck } from '../tools/contact_check.mjs';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const C = 'Northmove Partners';   // made-up company
const t = (title, subtitle = '', snippet = '') => contactCheck(C, { title, subtitle, snippet });
ok(t('Ann Lee - Programme Manager - Northmove Partners | LinkedIn') === '', 'Name - Role - Company: passes');
ok(t('Ann Lee - Programme Manager at Northmove Partners') === '', '"at Company" in the title: passes');
ok(t('Ann Lee - Programme Manager', 'London · Programme Manager · Northmove Partners') === '', 'subtitle company: passes');
ok(t('Ann Lee - Northmove Partners | LinkedIn') === '', 'company in the headline, no employer shown elsewhere: passes');
ok(/current company shown as "Riverbank AI"/.test(t('Ann Lee - Programme Manager - Riverbank AI | LinkedIn', '', 'Northmove Partners 2019-2025, London.')),
  'title shows another company, Northmove only in the snippet: rejected (the Outreach 83 case)');
ok(/current company shown as "Riverbank AI"/.test(t('Ann Lee - Programme Manager', 'Dublin · Programme Manager · Riverbank AI', 'Northmove Partners alumni')),
  'subtitle shows another company: rejected');
ok(/named only in the snippet/.test(t('Ann Lee - AI Transformation Programme Manager', '', 'London. 8 years at Northmove Partners in transformation.')),
  'no employer shown, company only in the snippet: rejected');
ok(/former/.test(t('Ann Lee - Programme Manager - Northmove Partners | LinkedIn', '', 'Former Northmove Partners consultant.')), '"Former Northmove": rejected');
ok(/former/.test(t('Ann Lee | ex-Northmove | Advisor')), '"ex-Northmove" in the headline: rejected');
ok(t('Ann Lee - Analyst - Other Co') !== '' && t('Ann Lee - Analyst') === 'Northmove Partners not named', 'another company only, or no company: rejected');
ok(/former/.test(t('Ann Lee - Manager - Riverbank AI', '', 'Previously Northmove Partners, London.')), '"Previously Northmove" in the snippet: rejected as former');
ok(t('Ann Lee - Analyst - Northmove Partners Ltd | LinkedIn') === '', 'company words match with Ltd added');
// CLI
const cli = args => { try { return execFileSync('node', ['tools/contact_check.mjs', ...args], { encoding: 'utf8' }).trim(); } catch (e) { return String(e.stdout).trim(); } };
ok(cli([C, 'Ann Lee - Manager - Northmove Partners']) === 'PASS', 'CLI: PASS');
ok(cli([C, 'Ann Lee - Manager - Riverbank AI', '', 'Northmove Partners 2019-2024']).startsWith('FAIL current company shown as'), 'CLI: FAIL with the reason');
// rf_contact_pick uses it
const rf = fs.readFileSync(new URL('../src/nodes/rf_contact_pick.js', import.meta.url), 'utf8');
ok(/contactCompanyWhy\(x\.o/.test(rf), 'rf_contact_pick checks contactCompanyWhy before a contact is picked');
const helpers = fs.readFileSync(new URL('../src/nodes/_helpers.js', import.meta.url), 'utf8');
const run = (B, res) => new Function('$', rf.replace('//@helpers', helpers))(n => ({ first: () => ({ json: n === 'RF Contact Search Build' ? B : n === 'Serper RF Contact Search' ? res : { markets: { UK: { aliases: ['London', 'United Kingdom'] } } } }), all: () => [] }));
const B = { rf_search: true, company: C, roles_out: [{ tier: 'A', role: 'Business Analyst', track: 'BA', market: 'UK', job_link: 'https://jobs.example/1' }], postings: [{ url: 'https://jobs.example/1' }], stats: {} };
let out;
try {
  out = run(B, { organic: [
    { title: 'John Doe - AI Transformation Programme Manager - Riverbank AI | LinkedIn', link: 'https://uk.linkedin.com/in/john-doe-1', snippet: 'London, United Kingdom. Northmove Partners 2019-2025. Business analysis.' },
    { title: 'Jane Roe - Business Analyst - Northmove Partners | LinkedIn', link: 'https://uk.linkedin.com/in/jane-roe-2', snippet: 'London, United Kingdom. Business analysis and operations.' }] })[0].json;
} catch (e) { out = { error: e.message }; }
const r = ((out || {}).roles_out || [])[0] || {};
ok(r.contact_name === 'Jane Roe', `role-first pick skips the person now at another company and takes the current employee (${r.contact_name || out.error || r.contact_why})`);
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
