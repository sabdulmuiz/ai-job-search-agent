// Checks the 8 Dec 2026 fix run (planner requests) outside n8n, on made-up companies and people: the follow-ups page never drops
// the proof point, copies from one poster collapse before the job sources' cap, mass posting counts copies from one company, the
// lead-generation posters are agencies, and a rejection under a confirmation-style subject is read from its body.
// Usage: node test/check_rules_28.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-08T02:45:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => '2026-12-08', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.started_ms = NOW; C.today = '2026-12-08';
const dollar = n => { if (n === 'Config') return one(C); throw new Error('node not run: ' + n); };
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const H = new Function('$', read('_helpers.js') + '\n' + read('_inbox.js') +
  '\nreturn { firstNote, firstNotes, proofFor, otherProof, posterCopies, massPosting, agencyWhy, ibTable, inboxContext, inboxMatch };')(dollar);

// ---- 4. the follow-ups page: the proof point is never dropped (the Elmstead Insights 59 shape: title plus proof just over 300) ----
{
  const pp = C.fallback_proof, proofs = Object.values(pp);
  const hasProof = t => proofs.some(p => t.includes(p));
  // a title long enough that the full title with the track's proof runs past 300 characters
  const T = 'Associate Manager - Commercial Analytics and Revenue Insights, Retail Banking Group';
  const n = H.firstNote(T, 'Harbour Bank Middle East', 'GTM');
  ok(n.length <= 300, `the hiring-manager note stays within 300 characters (${n.length})`);
  ok(hasProof(n), 'and keeps a proof point (shorter title, another proof or a shorter opening slot, never none)');
  const f = H.firstNotes(T, 'Harbour Bank Middle East', 'GTM', 'UAE');
  const proofOf = t => proofs.find(p => t.includes(p)) || '';
  ok(f.notes.every(x => hasProof(x.text) && x.text.length <= 300), 'every note on the page keeps a proof point within 300 characters');
  ok(proofOf(f.notes[0].text) !== proofOf(f.notes[1].text), 'the hiring-manager note never takes the team note\'s proof point');
  // a note that fits with the track's own proof keeps exactly that proof
  const s = H.firstNote('Revenue Analyst', 'Acme', 'GTM');
  ok(s.includes(H.proofFor('GTM')) && s.includes('[one detail from their post or this posting]'), 'a short note keeps the track\'s proof and the full opening slot');
  // even a very long title keeps a proof point
  const L = H.firstNote('Senior Commercial Strategy and Operations Associate Manager for Monetisation, Partnerships and Revenue Growth Planning across UKI, Benelux and the Nordics', 'Northmove International Holdings', 'STRAT');
  ok(hasProof(L), 'a very long title still keeps a proof point (' + L.length + ' characters)');
  const src = read('_inbox.js');
  ok(!/rs\.map\(r => \[r, ''\]\)/.test(src), 'the old "drop the proof" step is gone');
}

// ---- 5.1 copies from one poster, mass posting by one company, lead-generation posters ----
{
  const words = (v, salt = '') => Array.from({ length: 120 }, (_, i) => v[(i * 5 + i * i) % v.length] + (i % 7) + salt).join(' ');
  const text = words(['crm', 'pipeline', 'forecast', 'quota', 'dashboard', 'data', 'quality', 'renewal', 'territory', 'reporting', 'sales', 'finance']);
  const other = words(['ledger', 'variance', 'audit', 'month', 'close', 'board', 'pack', 'budget', 'cost', 'store', 'margin', 'treasury']);
  const copies = Array.from({ length: 12 }, (_, i) => ({ company: 'Ledgerline Insights', title: 'RevOps Engineer', market: 'UK', location: ['London', 'Leeds', 'Bristol'][i % 3], description: text + (i % 2 ? ' Apply today.' : '') }));
  const roles = [...copies,
    { company: 'Ledgerline Insights', title: 'Marketing Automation Engineer', market: 'UK', description: text },
    { company: 'Ledgerline Insights', title: 'RevOps Engineer', market: 'UAE', description: text },
    { company: 'Fernway', title: 'RevOps Engineer', market: 'UK', description: text },
    { company: 'Tallow Systems', title: 'Revenue Analyst', market: 'UK', description: text },
    { company: 'Tallow Systems', title: 'Revenue Analyst', market: 'UK', description: other }];
  const pc = H.posterCopies(roles);
  ok(pc.dropped.length === 11 && pc.by.get('Ledgerline Insights') === 11, `12 near-identical copies from one poster count once (${pc.dropped.length} dropped)`);
  ok(pc.keep.length === 6, 'another title, another market, another company and a different text are all kept');
  const sd = read('sources_done.js');
  ok(sd.indexOf('posterCopies(fresh)') > 0 && sd.indexOf('posterCopies(fresh)') < sd.indexOf('const discovered = fresh.slice(0, cap)'), 'sources_done collapses the copies before the max_postings cut');
  ok(/isAgency\(a\) - isAgency\(b\)/.test(sd), 'a named agency\'s roles sort after everyone else\'s before the cut');
  const mp = H.massPosting([0, 1, 2].map(i => ({ key: 'k' + i, company: 'Ledgerline Insights', location: 'London', title: 'RevOps Engineer', text })));
  ok(mp.size === 3 && /3 copies of the same title and near-identical text from Ledgerline Insights/.test(mp.get('k0')), 'mass_posting_min counts copies from one company: ' + (mp.get('k0') || 'none'));
  ok(H.massPosting([0, 1].map(i => ({ key: 'k' + i, company: 'Ledgerline Insights', location: 'London', title: 'RevOps Engineer', text }))).size === 0, 'two copies are still not a mass posting');
  for (const n of ['CFO Insights', 'United Media', 'Private Equity Insights']) ok(/recruitment agency/.test(H.agencyWhy(n, '', '')), `${n} is on the agency list (lead-generation poster)`);
  ok(!H.agencyWhy('Insights Family', '', ''), 'a company merely containing "Insights" is not an agency');
}

// ---- 5.3 a rejection under a confirmation-style subject is read from its body (made-up "Bluefinch Card") ----
{
  const PH = ['ID', 'Company', 'Role', 'Applied Date', 'Status', 'Outreach Date', 'Next Action', 'Notes'];
  const pipe = H.ibTable({ address: 'Pipeline!A1:H2', values: [PH, [231, 'Bluefinch Card', 'AI Marketing Automation Specialist', 46355, 'Outreach Sent', 46356, '', '']] });
  const outr = H.ibTable({ address: 'Outreach!A1:C1', values: [['Name', 'Company', 'Email']] });
  const targ = H.ibTable({ address: 'Target Companies!A1:D2', values: [['Company', 'Website Domain', 'Status', 'Notes'], ['Bluefinch Card', 'bluefinchcard.example', 'Researched', '']] });
  const mail = { id: 'mail-8', from: { emailAddress: { address: 'talent@bluefinchcard.teamtailor-mail.com', name: 'Bluefinch Card' } }, subject: 'Thanks for your application!', receivedDateTime: '2026-12-07T09:00:00Z',
    body: { content: 'Hi, thank you for applying for the AI Marketing Automation Specialist role at Bluefinch Card. After careful review we won\'t be progressing your application further this time.' } };
  const m = H.inboxMatch(mail, H.inboxContext(pipe, outr, targ));
  ok(m.type === 'rejection' && String(m.pid) === '231', 'a "Thanks for your application!" subject with "we won\'t be progressing your application" in the body is a rejection for 231: ' + m.type);
}

console.log(fails ? `FAILED (${fails})` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
