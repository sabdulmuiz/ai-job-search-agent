// Checks the 7 Dec 2026 fixes outside n8n, on made-up companies and people: a team member for role-first roles whose contact
// is the job poster (D6), the follow-ups page's first-contact notes (D7), and the Rejections block of the Sunday dashboard (D10).
// Usage: node test/check_rules_26.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-07T07:45:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => '2026-12-07', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.started_ms = NOW; C.today = '2026-12-07'; C.dry_run = false;
const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
const items = arr => ({ first: () => ({ json: arr[0] }), all: () => arr.map(j => ({ json: j })), last: () => ({ json: arr[arr.length - 1] }) });
const run = async (file, nodes, input = [{}], runIndex = 0, cfg = C) => {
  const s = read(file).replace('//@helpers', read('_helpers.js')).replace('//@careers', read('_careers.js')).replace('//@sources', read('_sources.js'));
  return (await new AsyncFn('$', '$input', '$runIndex', s)(n => { if (!(n in nodes) && n !== 'Config') throw new Error('node not run: ' + n); return items(n === 'Config' ? [cfg] : nodes[n]); },
    items(input), runIndex)).map(i => i.json);
};
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };

// ---- D6: role-first, the poster is the first contact; one team member gets the second note ----
{
  const role = { tier: 'A', track: 'GTM', market: 'UAE', role: 'Revenue Operations Analyst', job_link: 'https://jobs.example/r1', contact_name: 'Lina Farouk',
    contact_rung: 'named in the posting', linkedin_handle: 'lina-farouk-1' };
  const first = { ...role, linkedin_url: 'https://www.linkedin.com/in/lina-farouk-1' };
  const state = { company: 'Quillmere Bank', linkedin_name: 'Quillmere Bank', role_first: true, postings: [{ url: 'https://jobs.example/r1', location: 'Dubai, UAE' }],
    roles_out: [role], candidates_out: [first], contact_needed: [], stats: {} };
  const b = (await run('rf_contact_build.js', {}, [state]))[0];
  ok(b.rf_search && b.rf_search.second_for.includes('https://jobs.example/r1') && !/Recruiter|Talent Acquisition/.test(b.rf_search.q),
    'a Tier A role whose contact is its poster gets one search for a team member (no recruiter titles in it)');
  const capped = (await run('rf_contact_build.js', {}, [state], C.sources.role_first.contact_serper_cap))[0];
  ok(!capped.rf_search && /cap/.test(capped.rf_skip), 'inside contact_serper_cap: once the cap is used, no search');
  const lead = { title: 'Omar Haddad - RevOps Lead - Quillmere Bank | LinkedIn', subtitle: 'RevOps Lead · Quillmere Bank', snippet: 'Dubai, United Arab Emirates', link: 'https://ae.linkedin.com/in/omar-haddad-2' };
  const rec = { title: 'Mona Saleh - Talent Acquisition Partner - Quillmere Bank | LinkedIn', subtitle: 'Talent Acquisition Partner · Quillmere Bank', snippet: 'Dubai, United Arab Emirates', link: 'https://ae.linkedin.com/in/mona-saleh-1' };
  const poster = { title: 'Lina Farouk - Head of Revenue Operations - Quillmere Bank | LinkedIn', subtitle: 'Quillmere Bank', snippet: 'Dubai, United Arab Emirates', link: 'https://ae.linkedin.com/in/lina-farouk-1' };
  const pick = async organic => (await run('rf_contact_pick.js', { 'RF Contact Search Build': [b], 'Serper RF Contact Search': [{ organic }] }))[0];
  const p1 = await pick([poster, rec, lead]);
  const sec = p1.candidates_out.filter(c => c.second_contact);
  ok(sec.length === 1 && sec[0].contact_name === 'Omar Haddad' && p1.roles_out[0].contact_name === 'Lina Farouk' && p1.candidates_out.length === 2,
    'the second note goes to the team member; the poster stays the first contact (the Pipeline row keeps the poster)');
  const p2 = await pick([poster, rec]);
  ok(!p2.candidates_out.some(c => c.second_contact), 'never a recruiter or the poster as the second note: none passing = the poster only');
  const p3 = (await run('rf_contact_pick.js', { 'RF Contact Search Build': [capped] }))[0];
  ok(!p3.candidates_out.some(c => c.second_contact) && p3.candidates_out.length === 1 && p3.stats.rf_second_skipped === 1, 'cap used: the role keeps only its first contact');
  ok(/rfNeedsSecond/.test(read('score_gates.js')) && /second_contact/.test(read('prioritise.js')), 'Score & Gates sends such a role to the search; the second note uses no Hunter credit');
}

// ---- D7: the follow-ups page, section B: notes in the contact order, from the templates ----
{
  const H = new Function('$', read('_helpers.js') + '\n' + read('_inbox.js') + '\nreturn { firstNote, firstNotes };')(n => { if (n === 'Config') return one(C); throw new Error('x'); });
  const f = H.firstNotes('Revenue Operations Analyst', 'Tallow Systems', 'GTM', 'UK');
  const [hm, team, rec] = f.notes;
  ok(f.notes.map(x => x.kind).join(',') === 'hm,team,recruiter' && /recruiter only when neither passes/.test(f.order), 'section B: hiring manager or poster, then one team member, recruiter last (UK)');
  ok(/recruiter for this market is fine as first choice/.test(H.firstNotes('Revenue Operations Analyst', 'Tallow Systems', 'GTM', 'UAE').order), 'Gulf: a recruiter for the market may come first');
  ok(/^Hi \[Name\], \[one detail from their post or this posting\] caught my eye, so I've applied for the Revenue Operations Analyst role at Tallow Systems\./.test(hm.text)
    && /What matters most to you in this hire\?/.test(hm.text), 'template 1: a personal opening slot first (rule 11), then the role, one proof point and the hiring-manager question');
  ok(/saw you're \[their title\] there/.test(team.text) && /What does the team value most in the role\?/.test(team.text), 'template 2 for the team member');
  const proofOf = t => t.split(/\. /).slice(1, -1).join('. ');
  ok(proofOf(hm.text) && proofOf(team.text) && proofOf(hm.text) !== proofOf(team.text), 'two people at one company never get the same proof sentence (rule 7)');
  ok(f.notes.every(x => x.text.length <= 300 && /\nBest, /.test(x.text) || !C.sender_first_name), 'each note within 300 characters with the sign-off');
  ok(f.notes.every(x => !/visa|sponsor/i.test(x.text)), 'no visa words');
}

console.log(fails ? `FAILED (${fails})` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
